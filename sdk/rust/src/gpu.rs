//! One place that sets up a wgpu device (Metal on macOS), so the app, the
//! renderer and the tests all make the same choices.

#[derive(Debug, thiserror::Error)]
pub enum GpuError {
    #[error("no GPU adapter: {0}")]
    Adapter(#[from] wgpu::RequestAdapterError),
    #[error("could not open the device: {0}")]
    Device(#[from] wgpu::RequestDeviceError),
}

/// A wgpu instance with one device and queue.
pub struct Gpu {
    pub instance: wgpu::Instance,
    pub adapter: wgpu::Adapter,
    pub device: wgpu::Device,
    pub queue: wgpu::Queue,
}

/// A Metal-only instance. Environment overrides (`WGPU_*`) still apply, which
/// helps when debugging validation issues.
pub fn metal_instance() -> wgpu::Instance {
    instance_for(wgpu::Backends::METAL)
}

/// The instance off-screen work uses: Metal on macOS. Elsewhere (Linux
/// containers running the GPU tests) Vulkan or GL, typically a software
/// device such as SwiftShader or lavapipe found through `VK_ICD_FILENAMES`.
pub fn headless_instance() -> wgpu::Instance {
    if cfg!(target_os = "macos") {
        metal_instance()
    } else {
        instance_for(wgpu::Backends::VULKAN | wgpu::Backends::GL)
    }
}

fn instance_for(backends: wgpu::Backends) -> wgpu::Instance {
    let mut desc = wgpu::InstanceDescriptor::new_without_display_handle_from_env();
    desc.backends = backends;
    wgpu::Instance::new(desc)
}

impl Gpu {
    /// A device for off-screen work (the renderer process and tests): Metal
    /// on macOS, see [`headless_instance`] elsewhere.
    pub fn new_headless(label: &str) -> Result<Self, GpuError> {
        Self::new(headless_instance(), None, label)
    }

    /// A device able to present to `surface`, created from `instance`.
    pub fn new(instance: wgpu::Instance, surface: Option<&wgpu::Surface<'_>>, label: &str) -> Result<Self, GpuError> {
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: surface,
            force_fallback_adapter: false,
            ..Default::default()
        }))?;
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            label: Some(label),
            ..Default::default()
        }))?;
        // wgpu's default reaction to an error nobody captured is to panic.
        // Log instead: shader and pipeline errors are captured where they
        // can happen, and anything else should not take the app down.
        device.on_uncaptured_error(std::sync::Arc::new(|error: wgpu::Error| {
            tracing::error!(%error, "uncaptured GPU error");
        }));
        let info = adapter.get_info();
        tracing::info!(adapter = %info.name, backend = ?info.backend, label, "gpu ready");
        Ok(Self {
            instance,
            adapter,
            device,
            queue,
        })
    }
}
