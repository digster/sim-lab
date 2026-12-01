//! The grid plane drawn in mesh mode: `grid` x `grid` vertices on y = 0,
//! spanning `size` world units, centred on the origin.

use wgpu::util::DeviceExt;

#[repr(C)]
#[derive(Debug, Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
pub struct GridVertex {
    pub position: [f32; 3],
    pub uv: [f32; 2],
}

pub struct GridMesh {
    vertices: wgpu::Buffer,
    indices: wgpu::Buffer,
    index_count: u32,
}

impl GridMesh {
    /// Matches `position` (location 0) and `uv` (location 1) in the
    /// preludes.
    pub fn vertex_layout() -> wgpu::VertexBufferLayout<'static> {
        const ATTRIBUTES: [wgpu::VertexAttribute; 2] = wgpu::vertex_attr_array![0 => Float32x3, 1 => Float32x2];
        wgpu::VertexBufferLayout {
            array_stride: std::mem::size_of::<GridVertex>() as u64,
            step_mode: wgpu::VertexStepMode::Vertex,
            attributes: &ATTRIBUTES,
        }
    }

    pub fn new(device: &wgpu::Device, grid: u32, size: f32) -> Self {
        let (vertices, indices) = Self::build(grid, size);
        Self {
            vertices: device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("simlab grid vertices"),
                contents: bytemuck::cast_slice(&vertices),
                usage: wgpu::BufferUsages::VERTEX,
            }),
            indices: device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("simlab grid indices"),
                contents: bytemuck::cast_slice(&indices),
                usage: wgpu::BufferUsages::INDEX,
            }),
            index_count: indices.len() as u32,
        }
    }

    /// Vertices row by row (z outer, x inner); two triangles per cell.
    pub fn build(grid: u32, size: f32) -> (Vec<GridVertex>, Vec<u32>) {
        let n = grid.max(2);
        let step = 1.0 / (n - 1) as f32;
        let mut vertices = Vec::with_capacity((n * n) as usize);
        for j in 0..n {
            for i in 0..n {
                let (u, v) = (i as f32 * step, j as f32 * step);
                vertices.push(GridVertex {
                    position: [(u - 0.5) * size, 0.0, (v - 0.5) * size],
                    uv: [u, v],
                });
            }
        }
        let mut indices = Vec::with_capacity(((n - 1) * (n - 1) * 6) as usize);
        for j in 0..n - 1 {
            for i in 0..n - 1 {
                let a = j * n + i;
                let (b, c, d) = (a + 1, a + n, a + n + 1);
                indices.extend_from_slice(&[a, c, b, b, c, d]);
            }
        }
        (vertices, indices)
    }

    pub fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        pass.set_vertex_buffer(0, self.vertices.slice(..));
        pass.set_index_buffer(self.indices.slice(..), wgpu::IndexFormat::Uint32);
        pass.draw_indexed(0..self.index_count, 0, 0..1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grid_covers_the_plane() {
        let (v, i) = GridMesh::build(3, 2.0);
        assert_eq!(v.len(), 9);
        assert_eq!(i.len(), 2 * 2 * 6);
        assert_eq!(v[0].position, [-1.0, 0.0, -1.0]);
        assert_eq!(v[8].position, [1.0, 0.0, 1.0]);
        assert_eq!(v[4].uv, [0.5, 0.5]);
        assert!(i.iter().all(|&ix| ix < 9));
    }
}
