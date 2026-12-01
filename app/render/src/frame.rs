//! Per-frame inputs every shader sees, and the orbit camera.

use glam::{Mat4, Vec3};
use simlab_core::CameraOptions;

/// The `frame` uniform block. Layout is shared with the GLSL and WGSL
/// preludes in `prelude.rs`; keep them in step.
#[repr(C)]
#[derive(Debug, Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
pub struct FrameUniforms {
    /// Width and height in pixels, pixels per point, aspect ratio.
    pub resolution: [f32; 4],
    /// Pointer x, y in pixels (top-left origin), button pressed (0/1),
    /// pointer inside the pane (0/1).
    pub mouse: [f32; 4],
    /// Seconds since start, seconds since the last frame, frame number.
    pub time: [f32; 4],
    pub view: [f32; 16],
    pub projection: [f32; 16],
    pub view_projection: [f32; 16],
    pub inverse_view_projection: [f32; 16],
    /// Camera position in world space.
    pub camera: [f32; 4],
    /// Keys held while the output pane has focus: bit `code` set for each
    /// held key code (see [`key_code`]).
    pub keys: [u32; 4],
}

/// Held keys as a 128-bit set of classic key codes.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Keys(pub [u32; 4]);

impl Keys {
    pub fn set(&mut self, code: u32, down: bool) {
        if code < 128 {
            let (word, bit) = ((code / 32) as usize, 1u32 << (code % 32));
            if down {
                self.0[word] |= bit;
            } else {
                self.0[word] &= !bit;
            }
        }
    }

    pub fn is_down(&self, code: u32) -> bool {
        code < 128 && self.0[(code / 32) as usize] & (1 << (code % 32)) != 0
    }
}

/// The classic key code (as `KeyboardEvent.keyCode`, and ShaderToy's
/// keyboard texture) for a physical key, from `KeyboardEvent.code`. Only
/// keys whose code is below 128 have one: letters (A = 65), digits
/// (0 = 48), numpad digits (96), arrows (left 37, up 38, right 39, down
/// 40), space (32), enter (13), backspace (8), shift (16), control (17),
/// alt/option (18).
pub fn key_code(code: &str) -> Option<u32> {
    let single = |rest: &str, base: u32, first: char| {
        let mut chars = rest.chars();
        match (chars.next(), chars.next()) {
            (Some(c), None) => (c as u32).checked_sub(first as u32).map(|i| base + i),
            _ => None,
        }
    };
    if let Some(letter) = code.strip_prefix("Key") {
        single(letter, 65, 'A').filter(|c| *c <= 90)
    } else if let Some(digit) = code.strip_prefix("Digit") {
        single(digit, 48, '0').filter(|c| *c <= 57)
    } else if let Some(digit) = code.strip_prefix("Numpad") {
        single(digit, 96, '0').filter(|c| *c <= 105)
    } else {
        match code {
            "Space" => Some(32),
            "Enter" | "NumpadEnter" => Some(13),
            "Backspace" => Some(8),
            "Tab" => Some(9),
            "Escape" => Some(27),
            "ArrowLeft" => Some(37),
            "ArrowUp" => Some(38),
            "ArrowRight" => Some(39),
            "ArrowDown" => Some(40),
            "ShiftLeft" | "ShiftRight" => Some(16),
            "ControlLeft" | "ControlRight" => Some(17),
            "AltLeft" | "AltRight" => Some(18),
            _ => None,
        }
    }
}

/// Pointer state in pane pixels, top-left origin.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Pointer {
    pub x: f32,
    pub y: f32,
    pub pressed: bool,
    pub inside: bool,
}

/// What the caller knows about the frame being drawn.
#[derive(Debug, Clone, Copy)]
pub struct FrameInputs {
    pub width: u32,
    pub height: u32,
    pub pixel_ratio: f32,
    pub time: f32,
    pub delta: f32,
    pub frame: u64,
    pub pointer: Pointer,
    pub keys: Keys,
}

impl FrameUniforms {
    pub fn new(inputs: &FrameInputs, camera: &OrbitCamera) -> Self {
        let (w, h) = (inputs.width.max(1) as f32, inputs.height.max(1) as f32);
        let aspect = w / h;
        let view = camera.view();
        let projection = camera.projection(aspect);
        let view_projection = projection * view;
        let eye = camera.eye();
        let p = inputs.pointer;
        Self {
            resolution: [w, h, inputs.pixel_ratio, aspect],
            mouse: [p.x, p.y, f32::from(u8::from(p.pressed)), f32::from(u8::from(p.inside))],
            time: [inputs.time, inputs.delta, inputs.frame as f32, 0.0],
            view: view.to_cols_array(),
            projection: projection.to_cols_array(),
            view_projection: view_projection.to_cols_array(),
            inverse_view_projection: view_projection.inverse().to_cols_array(),
            camera: [eye.x, eye.y, eye.z, 1.0],
            keys: inputs.keys.0,
        }
    }
}

/// Orbits a target point: drag to rotate, wheel to zoom.
#[derive(Debug, Clone, PartialEq)]
pub struct OrbitCamera {
    pub target: Vec3,
    pub distance: f32,
    /// Degrees.
    pub yaw: f32,
    /// Degrees, kept within ±89 so the view never flips.
    pub pitch: f32,
    /// Vertical field of view, degrees.
    pub fov: f32,
}

impl OrbitCamera {
    pub fn new(options: &CameraOptions) -> Self {
        Self {
            target: Vec3::from(options.target),
            distance: options.distance,
            yaw: options.yaw,
            pitch: options.pitch,
            fov: options.fov,
        }
    }

    pub fn eye(&self) -> Vec3 {
        let (yaw, pitch) = (self.yaw.to_radians(), self.pitch.to_radians());
        let dir = Vec3::new(pitch.cos() * yaw.sin(), pitch.sin(), pitch.cos() * yaw.cos());
        self.target + dir * self.distance
    }

    pub fn view(&self) -> Mat4 {
        glam::camera::rh::view::look_at_mat4(self.eye(), self.target, Vec3::Y)
    }

    /// wgpu's clip space is Y-up with depth 0..1, glam's `directx` convention.
    pub fn projection(&self, aspect: f32) -> Mat4 {
        let far = (self.distance * 50.0).max(1000.0);
        glam::camera::rh::proj::directx::perspective(self.fov.to_radians(), aspect, 0.05, far)
    }

    /// Rotates by a pointer drag of (`dx`, `dy`) points.
    pub fn drag(&mut self, dx: f32, dy: f32) {
        self.yaw -= dx * 0.3;
        self.pitch = (self.pitch + dy * 0.3).clamp(-89.0, 89.0);
    }

    /// Zooms by a wheel delta (positive = away).
    pub fn zoom(&mut self, delta: f32) {
        self.distance = (self.distance * (1.0 + delta * 0.001)).clamp(0.1, 10_000.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout_is_336_bytes() {
        // 3 vec4 + 4 mat4 + 1 vec4 + 1 uvec4, as declared by both preludes.
        assert_eq!(std::mem::size_of::<FrameUniforms>(), 336);
    }

    #[test]
    fn key_codes_follow_the_classic_numbers() {
        assert_eq!(key_code("KeyA"), Some(65));
        assert_eq!(key_code("KeyZ"), Some(90));
        assert_eq!(key_code("Digit7"), Some(55));
        assert_eq!(key_code("Numpad2"), Some(98));
        assert_eq!(key_code("ArrowUp"), Some(38));
        assert_eq!(key_code("Space"), Some(32));
        assert_eq!(key_code("ShiftRight"), Some(16));
        assert_eq!(key_code("KeyAB"), None);
        assert_eq!(key_code("Semicolon"), None);
        let mut keys = Keys::default();
        keys.set(65, true);
        keys.set(38, true);
        keys.set(200, true);
        assert!(keys.is_down(65) && keys.is_down(38) && !keys.is_down(66));
        keys.set(65, false);
        assert!(!keys.is_down(65));
    }

    #[test]
    fn camera_orbits_and_clamps() {
        let mut cam = OrbitCamera::new(&CameraOptions {
            yaw: 0.0,
            pitch: 0.0,
            distance: 10.0,
            ..Default::default()
        });
        assert!((cam.eye() - Vec3::new(0.0, 0.0, 10.0)).length() < 1e-4);
        cam.drag(0.0, 1000.0);
        assert_eq!(cam.pitch, 89.0);
        cam.zoom(1000.0);
        assert!((cam.distance - 20.0).abs() < 1e-3);
    }

    #[test]
    fn target_projects_to_the_centre() {
        let cam = OrbitCamera::new(&CameraOptions::default());
        let clip = cam.projection(1.5) * cam.view() * cam.target.extend(1.0);
        let ndc = clip.truncate() / clip.w;
        assert!(ndc.x.abs() < 1e-4 && ndc.y.abs() < 1e-4);
        assert!((0.0..1.0).contains(&ndc.z));
    }
}
