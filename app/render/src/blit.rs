//! Draws a texture into the output pane: shared surfaces from native
//! programs, CPU frames, and still images.

use crate::image::Image;

/// How a source whose aspect ratio differs from the pane is placed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fit {
    /// Fill the pane, distorting if needed (shared surfaces are already
    /// pane-sized, so this is exact for them).
    Stretch,
    /// Whole image visible, letterboxed.
    Contain,
}

const SHADER: &str = "
struct Placement { scale: vec2<f32>, _pad: vec2<f32> }
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> placement: Placement;

struct Out { @builtin(position) position: vec4<f32>, @location(0) uv: vec2<f32> }

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> Out {
    // Triangle strip over a quad; uv has a top-left origin like textures.
    let corner = vec2<f32>(f32(i & 1u), f32((i >> 1u) & 1u));
    var out: Out;
    out.position = vec4<f32>((corner * 2.0 - 1.0) * placement.scale, 0.0, 1.0);
    out.uv = vec2<f32>(corner.x, 1.0 - corner.y);
    return out;
}

@fragment
fn fs_main(in: Out) -> @location(0) vec4<f32> {
    return vec4<f32>(textureSample(tex, samp, in.uv).rgb, 1.0);
}
";

pub struct BlitPass {
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
}

/// A texture bound for blitting, with its own placement uniform.
pub struct BlitSource {
    bind_group: wgpu::BindGroup,
    placement: wgpu::Buffer,
    size: (u32, u32),
    // Keeps the texture alive while bound.
    _texture: Option<wgpu::Texture>,
}

impl BlitSource {
    /// The source's size in pixels.
    pub fn size(&self) -> (u32, u32) {
        self.size
    }

    /// Replaces the pixels of a source made by [`BlitPass::writable`] or
    /// [`BlitPass::upload`]. `rgba` must be `width * height * 4` bytes.
    pub fn write(&self, queue: &wgpu::Queue, rgba: &[u8]) {
        let Some(texture) = &self._texture else { return };
        let (width, height) = self.size;
        queue.write_texture(
            texture.as_image_copy(),
            rgba,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(width * 4),
                rows_per_image: Some(height),
            },
            texture.size(),
        );
    }
}

impl BlitPass {
    pub fn new(device: &wgpu::Device, color_format: wgpu::TextureFormat) -> Self {
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("simlab blit"),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("simlab blit"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::VERTEX,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("simlab blit"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("simlab blit"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("vs_main"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("fs_main"),
                targets: &[Some(color_format.into())],
                compilation_options: Default::default(),
            }),
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleStrip,
                ..Default::default()
            },
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("simlab blit"),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });
        Self {
            pipeline,
            layout,
            sampler,
        }
    }

    /// Binds an existing texture view of `size` pixels.
    pub fn bind(&self, device: &wgpu::Device, view: &wgpu::TextureView, size: (u32, u32)) -> BlitSource {
        self.bind_inner(device, view, size, None)
    }

    /// Uploads a CPU image and binds it.
    pub fn upload(&self, device: &wgpu::Device, queue: &wgpu::Queue, image: &Image) -> BlitSource {
        let source = self.writable(device, (image.width, image.height));
        source.write(queue, &image.rgba);
        source
    }

    /// An RGBA8 texture of `size` to stream CPU frames into with
    /// [`BlitSource::write`].
    pub fn writable(&self, device: &wgpu::Device, (width, height): (u32, u32)) -> BlitSource {
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("simlab frames"),
            size: wgpu::Extent3d {
                width: width.max(1),
                height: height.max(1),
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let view = texture.create_view(&Default::default());
        self.bind_inner(device, &view, (width, height), Some(texture))
    }

    fn bind_inner(
        &self,
        device: &wgpu::Device,
        view: &wgpu::TextureView,
        size: (u32, u32),
        texture: Option<wgpu::Texture>,
    ) -> BlitSource {
        let placement = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("simlab blit placement"),
            size: 16,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("simlab blit"),
            layout: &self.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(view),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(&self.sampler),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: placement.as_entire_binding(),
                },
            ],
        });
        BlitSource {
            bind_group,
            placement,
            size,
            _texture: texture,
        }
    }

    /// Records a pass drawing `source` into `target` (of `target_size`),
    /// clearing the rest to black.
    pub fn encode(
        &self,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        target_size: (u32, u32),
        source: &BlitSource,
        fit: Fit,
    ) {
        let scale = placement_scale(source.size, target_size, fit);
        queue.write_buffer(
            &source.placement,
            0,
            bytemuck::cast_slice(&[scale[0], scale[1], 0.0, 0.0]),
        );
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("simlab blit"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &source.bind_group, &[]);
        pass.draw(0..4, 0..1);
    }
}

/// Clip-space half extents of the drawn quad.
pub fn placement_scale(source: (u32, u32), target: (u32, u32), fit: Fit) -> [f32; 2] {
    match fit {
        Fit::Stretch => [1.0, 1.0],
        Fit::Contain => {
            let src = source.0.max(1) as f32 / source.1.max(1) as f32;
            let dst = target.0.max(1) as f32 / target.1.max(1) as f32;
            if src > dst { [1.0, dst / src] } else { [src / dst, 1.0] }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn contain_letterboxes_the_long_side() {
        assert_eq!(placement_scale((200, 100), (100, 100), Fit::Contain), [1.0, 0.5]);
        assert_eq!(placement_scale((100, 200), (100, 100), Fit::Contain), [0.5, 1.0]);
        assert_eq!(placement_scale((100, 200), (100, 100), Fit::Stretch), [1.0, 1.0]);
    }
}
