//! The native GPU layer that sits *under* the web view.
//!
//! wry makes the WKWebView a subview of a plain parent view that fills the
//! window. We add one more subview to that parent, positioned below the web
//! view, whose backing layer is a `CAMetalLayer`. Wherever the page is
//! transparent (the output pane's cut-out), this layer shows through.
//!
//! Coordinate spaces (the part that is easy to get wrong):
//! - *page*: CSS pixels from the top-left of the page viewport. This is what
//!   the web UI reports. One CSS pixel is one AppKit point at zoom 1.
//! - *web view*: the WKWebView's own bounds. Tauri's default title bar style
//!   makes the content view full-size, so the web view runs under the title
//!   bar, and since macOS 26 WebKit starts the page viewport below it
//!   (`obscuredContentInsets`, 32 pt on this Mac). Page → web view therefore
//!   adds that inset; see [`NativeLayer::viewport_origin`].
//! - *parent* / *window*: AppKit coordinates, reached with `convertRect`.
//!
//! There is one such view per output slot (the algorithm screen's pane and
//! a comparison's second pane); they never overlap.
//!
//! All AppKit calls here must run on the main thread. The views are kept in
//! a main-thread-local list ([`with_slot_layer`]) rather than in shared
//! state, because AppKit views are not `Send`.

use std::cell::RefCell;
use std::ffi::c_void;

use objc2::rc::Retained;
use objc2::{ClassType, MainThreadMarker};
use objc2_app_kit::{
    NSAutoresizingMaskOptions, NSBitmapImageFileType, NSBitmapImageRep, NSEvent, NSEventType, NSImage, NSView,
    NSWindow, NSWindowOrderingMode,
};
use objc2_foundation::{
    NSDictionary, NSEdgeInsets, NSError, NSNumber, NSObjectNSKeyValueCoding, NSObjectProtocol, NSPoint, NSRect, NSSize,
    NSString,
};
use objc2_quartz_core::{CAMetalLayer, CATransaction};
use objc2_web_kit::WKWebView;

use crate::state::PaneRect;

/// Encodes an NSImage's first bitmap as PNG.
fn png_from_image(image: &NSImage) -> Option<Vec<u8>> {
    let tiff = image.TIFFRepresentation()?;
    let rep = NSBitmapImageRep::imageRepWithData(&tiff)?;
    // SAFETY: an empty property dictionary is valid for PNG.
    let png = unsafe { rep.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new()) }?;
    Some(png.to_vec())
}

#[derive(Debug, thiserror::Error)]
pub enum LayerError {
    #[error("the web view has no parent view")]
    NoParent,
    #[error("the web view is not in a window yet")]
    NoWindow,
}

thread_local! {
    /// The installed layers, by slot. Only ever touched on the main thread.
    static LAYERS: RefCell<Vec<NativeLayer>> = const { RefCell::new(Vec::new()) };
}

/// Runs `f` with the main pane's layer, if installed. Main thread only.
pub fn with_layer<R>(f: impl FnOnce(&NativeLayer) -> R) -> Option<R> {
    with_slot_layer(0, f)
}

/// Runs `f` with `slot`'s layer, if installed. Main thread only.
pub fn with_slot_layer<R>(slot: usize, f: impl FnOnce(&NativeLayer) -> R) -> Option<R> {
    LAYERS.with(|layers| layers.borrow().get(slot).map(f))
}

pub struct NativeLayer {
    view: Retained<NSView>,
    layer: Retained<CAMetalLayer>,
    webview: Retained<NSView>,
}

/// A `CAMetalLayer` handed to the compositor thread.
///
/// SAFETY of `Send`: the compositor only reads `bounds` and `contentsScale`
/// (atomic properties, the same reads wgpu itself does off the main thread)
/// and gives the pointer to wgpu, which is designed to present from any thread.
pub struct LayerHandle(Retained<CAMetalLayer>);
unsafe impl Send for LayerHandle {}

impl LayerHandle {
    pub fn as_ptr(&self) -> *mut c_void {
        Retained::as_ptr(&self.0) as *mut c_void
    }

    /// The layer's current size in pixels, which is what the drawable should
    /// match. Follows AppKit autoresizing immediately, before the web UI
    /// reports a new rect.
    pub fn pixel_size(&self) -> (u32, u32) {
        let bounds = self.0.bounds();
        let scale = self.0.contentsScale();
        (
            (bounds.size.width * scale).round().max(0.0) as u32,
            (bounds.size.height * scale).round().max(0.0) as u32,
        )
    }
}

/// Facts about the layer's placement, for diagnostics and tests.
#[derive(Debug, Clone, serde::Serialize)]
pub struct LayerReport {
    /// The view's frame in page coordinates (CSS px, top-left origin), i.e.
    /// directly comparable with the rect the web UI reported.
    pub frame_in_page: [f64; 4],
    /// Where the page viewport starts inside the web view, in points.
    pub viewport_origin: [f64; 2],
    /// The view's frame in web-view coordinates (top-left origin, points),
    /// straight from AppKit with no page mapping involved.
    pub frame_in_webview: [f64; 4],
    pub webview_bounds: [f64; 2],
    pub contents_scale: f64,
    pub hidden: bool,
    pub layer_is_metal: bool,
    pub below_webview: bool,
    pub webview_draws_background: Option<bool>,
}

impl NativeLayer {
    /// Inserts `count` Metal-backed views under `webview` (a `WKWebView*`
    /// from Tauri), one per output slot, and stores them in the main-thread
    /// list.
    pub fn install(webview: *mut c_void, mtm: MainThreadMarker, count: usize) -> Result<Vec<LayerHandle>, LayerError> {
        // SAFETY: Tauri hands us a live WKWebView, which is an NSView.
        let webview: Retained<NSView> =
            unsafe { Retained::retain(webview.cast::<NSView>()) }.ok_or(LayerError::NoParent)?;
        // SAFETY: plain property read on the main thread.
        let parent = unsafe { webview.superview() }.ok_or(LayerError::NoParent)?;
        let window = webview.window().ok_or(LayerError::NoWindow)?;
        let mut handles = Vec::with_capacity(count);
        for _ in 0..count {
            handles.push(Self::install_one(&webview, &parent, &window, mtm));
        }
        tracing::info!(count, "native Metal layers installed under the web view");
        Ok(handles)
    }

    fn install_one(
        webview: &Retained<NSView>,
        parent: &NSView,
        window: &NSWindow,
        mtm: MainThreadMarker,
    ) -> LayerHandle {
        let layer = CAMetalLayer::new();
        layer.setContentsScale(window.backingScaleFactor());

        // Layer-hosting view: set the layer first, then ask for layer backing,
        // so AppKit uses our CAMetalLayer instead of making its own.
        let view = NSView::initWithFrame(mtm.alloc(), NSRect::ZERO);
        view.setLayer(Some(&layer));
        view.setWantsLayer(true);
        // Fixed margins, flexible size. During a live resize AppKit stretches
        // the view along with the window in the same frame, before the web UI
        // has reported its new layout; the UI's report then corrects it.
        view.setAutoresizingMask(
            NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable,
        );
        // Hidden until a screen with an output pane reports its rect.
        view.setHidden(true);
        parent.addSubview_positioned_relativeTo(&view, NSWindowOrderingMode::Below, Some(webview));

        let handle = LayerHandle(layer.clone());
        LAYERS.with(|layers| {
            layers.borrow_mut().push(NativeLayer {
                view,
                layer,
                webview: webview.clone(),
            });
        });
        handle
    }

    /// Where the page viewport's top-left corner sits inside the web view,
    /// in points. WebKit insets the viewport by `obscuredContentInsets`
    /// (macOS 26+; derived from the title-bar safe area unless an app sets
    /// it). Older WebKit has no such inset, so the origin is (0, 0).
    pub fn viewport_origin(&self) -> (f64, f64) {
        let selector = objc2::sel!(obscuredContentInsets);
        if !self.webview.respondsToSelector(selector) {
            return (0.0, 0.0);
        }
        // SAFETY: the selector exists (checked above) and returns NSEdgeInsets.
        let insets: NSEdgeInsets = unsafe { objc2::msg_send![&*self.webview, obscuredContentInsets] };
        (insets.left, insets.top)
    }

    /// Converts a page rect (CSS px, top-left origin) to the web view's own
    /// coordinate system, honouring whether it is flipped.
    fn page_rect_to_webview(&self, x: f64, y: f64, width: f64, height: f64) -> NSRect {
        let (ox, oy) = self.viewport_origin();
        let (x, top) = (x + ox, y + oy);
        let y = if self.webview.isFlipped() {
            top
        } else {
            self.webview.bounds().size.height - top - height
        };
        NSRect::new(NSPoint::new(x, y), NSSize::new(width, height))
    }

    /// Moves the view to sit exactly under the pane's cut-out.
    pub fn set_frame(&self, rect: &PaneRect) {
        let Some(parent) = (unsafe { self.view.superview() }) else {
            return;
        };
        let in_webview = self.page_rect_to_webview(rect.x, rect.y, rect.width, rect.height);
        let frame = self.webview.convertRect_toView(in_webview, Some(&parent));

        // Without this, Core Animation would animate the move over 0.25 s.
        CATransaction::begin();
        CATransaction::setDisableActions(true);
        self.view.setFrame(frame);
        self.layer.setContentsScale(rect.scale);
        CATransaction::commit();
    }

    /// Hides the layer (no output pane on screen) or shows it again.
    pub fn set_visible(&self, visible: bool) {
        CATransaction::begin();
        CATransaction::setDisableActions(true);
        self.view.setHidden(!visible);
        CATransaction::commit();
    }

    pub fn window(&self) -> Option<Retained<NSWindow>> {
        self.view.window()
    }

    /// A point given relative to the native view's top-left corner (points),
    /// in window coordinates. Used to click "on the layer" without going
    /// through the page mapping, so WebKit's own hit-testing is the referee.
    pub fn layer_point_to_window(&self, dx: f64, dy: f64) -> NSPoint {
        let bounds = self.view.bounds();
        let local = if self.view.isFlipped() {
            NSPoint::new(dx, dy)
        } else {
            NSPoint::new(dx, bounds.size.height - dy)
        };
        self.view.convertPoint_toView(local, None)
    }

    /// Asks WebKit for a snapshot of the page and calls `done` with it as PNG
    /// bytes (or `None`). WebKit renders the snapshot itself, so no Screen
    /// Recording permission is involved; the cut-out comes out transparent.
    pub fn snapshot_page(&self, done: impl FnOnce(Option<Vec<u8>>) + Send + 'static) {
        // The completion block must be `Fn`; it runs once, so park `done` in
        // a slot and take it out on the first call.
        let slot = std::sync::Mutex::new(Some(done));
        let block = block2::RcBlock::new(move |image: *mut NSImage, _error: *mut NSError| {
            // SAFETY: WebKit passes a valid NSImage or nil.
            let png = unsafe { image.as_ref() }.and_then(png_from_image);
            if let Some(done) = slot.lock().unwrap().take() {
                done(png);
            }
        });
        // SAFETY: wry's web view is a WKWebView; we only reinterpret the
        // pointer we already hold a strong reference to.
        let webview: &WKWebView = unsafe { &*(Retained::as_ptr(&self.webview) as *const WKWebView) };
        // SAFETY: nil configuration means "the visible bounds"; the block
        // matches the expected signature.
        unsafe { webview.takeSnapshotWithConfiguration_completionHandler(None, &block) };
    }

    /// Hands a mouse event straight to the web view's responder methods.
    ///
    /// Used by the self-check when the app is not active: a click sent through
    /// `NSWindow.sendEvent` to an inactive app is spent on activation, which
    /// macOS declines while the user works elsewhere. WebKit still maps the
    /// event's window location into the page itself.
    pub fn deliver_to_webview(&self, event: &NSEvent) {
        match event.r#type() {
            NSEventType::LeftMouseDown => self.webview.mouseDown(event),
            NSEventType::LeftMouseDragged => self.webview.mouseDragged(event),
            NSEventType::LeftMouseUp => self.webview.mouseUp(event),
            _ => self.webview.mouseMoved(event),
        }
    }

    /// The native view's frame in web-view coordinates, top-left origin.
    fn frame_in_webview(&self) -> [f64; 4] {
        let r = self.view.convertRect_toView(self.view.bounds(), Some(&self.webview));
        let top = if self.webview.isFlipped() {
            r.origin.y
        } else {
            self.webview.bounds().size.height - r.origin.y - r.size.height
        };
        [r.origin.x, top, r.size.width, r.size.height]
    }

    /// The native view's frame converted back to page coordinates, for
    /// comparison with what the web UI reported.
    fn frame_in_page(&self) -> [f64; 4] {
        let in_webview = self.view.convertRect_toView(self.view.bounds(), Some(&self.webview));
        let (ox, oy) = self.viewport_origin();
        let top = if self.webview.isFlipped() {
            in_webview.origin.y
        } else {
            self.webview.bounds().size.height - in_webview.origin.y - in_webview.size.height
        };
        [
            in_webview.origin.x - ox,
            top - oy,
            in_webview.size.width,
            in_webview.size.height,
        ]
    }

    pub fn report(&self) -> LayerReport {
        let below_webview = unsafe { self.view.superview() }
            .map(|parent| {
                let subviews = parent.subviews();
                let index_of = |target: &NSView| {
                    (0..subviews.count()).find(|&i| std::ptr::eq(&*subviews.objectAtIndex(i), target))
                };
                matches!((index_of(&self.view), index_of(&self.webview)), (Some(a), Some(b)) if a < b)
            })
            .unwrap_or(false);

        // `drawsBackground` is the private WKWebView switch wry turns off;
        // reading it back confirms the page is composited without a backdrop.
        let draws_background = self
            .webview
            .valueForKey(&NSString::from_str("drawsBackground"))
            .and_then(|value| value.downcast::<NSNumber>().ok())
            .map(|number| number.as_bool());

        LayerReport {
            frame_in_page: self.frame_in_page(),
            viewport_origin: {
                let (x, y) = self.viewport_origin();
                [x, y]
            },
            frame_in_webview: self.frame_in_webview(),
            webview_bounds: [self.webview.bounds().size.width, self.webview.bounds().size.height],
            contents_scale: self.layer.contentsScale(),
            hidden: self.view.isHidden(),
            layer_is_metal: self
                .view
                .layer()
                .is_some_and(|layer| layer.isKindOfClass(CAMetalLayer::class())),
            below_webview,
            webview_draws_background: draws_background,
        }
    }
}
