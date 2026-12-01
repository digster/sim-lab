//! Frames read back asynchronously come back complete, unpadded and in
//! order, and a full grabber declines instead of blocking.

use simlab::gpu::Gpu;
use simlab_render::{COLOR_FORMAT, FrameGrabber, OffscreenTarget};

fn fill(gpu: &Gpu, target: &OffscreenTarget, value: f64) {
    let mut encoder = gpu.device.create_command_encoder(&Default::default());
    encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: None,
        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
            view: &target.view,
            depth_slice: None,
            resolve_target: None,
            ops: wgpu::Operations {
                load: wgpu::LoadOp::Clear(wgpu::Color {
                    r: value,
                    g: 0.0,
                    b: 1.0,
                    a: 1.0,
                }),
                store: wgpu::StoreOp::Store,
            },
        })],
        ..Default::default()
    });
    gpu.queue.submit([encoder.finish()]);
}

#[test]
fn grabbed_frames_arrive_in_order_without_padding() {
    let gpu = Gpu::new_headless("grabber test").expect("a Metal device");
    // 50 px rows are 200 bytes, padded to 256 on the GPU.
    let size = (50, 20);
    let target = OffscreenTarget::new(&gpu.device, size, COLOR_FORMAT);
    let mut grabber = FrameGrabber::new(&gpu.device, size, 3);

    let mut frames = Vec::new();
    for i in 0..6 {
        fill(&gpu, &target, f64::from(i) / 5.0);
        if !grabber.grab(&gpu.queue, &gpu.device, &target.texture, f64::from(i)) {
            // Every slot busy: collect (waiting), then the slot is free again.
            frames.extend(grabber.collect(&gpu.device, true));
            assert!(grabber.grab(&gpu.queue, &gpu.device, &target.texture, f64::from(i)));
        }
        frames.extend(grabber.collect(&gpu.device, false));
    }
    frames.extend(grabber.collect(&gpu.device, true));
    assert_eq!(grabber.in_flight(), 0);

    let times: Vec<f64> = frames.iter().map(|f| f.time).collect();
    assert_eq!(times, [0.0, 1.0, 2.0, 3.0, 4.0, 5.0]);
    for (i, frame) in frames.iter().enumerate() {
        assert_eq!(frame.data.len(), 50 * 20 * 4);
        // BGRA: blue is full, red follows the fill value.
        let red = frame.data[2];
        let expected = (i as f64 / 5.0 * 255.0).round() as i32;
        assert!(
            (i32::from(red) - expected).abs() <= 1,
            "frame {i}: red {red}, expected {expected}"
        );
        assert!(
            frame.data.chunks(4).all(|px| px == &frame.data[..4]),
            "frame {i} is uniform"
        );
    }
}

#[test]
fn a_full_grabber_declines() {
    let gpu = Gpu::new_headless("grabber test").expect("a Metal device");
    let target = OffscreenTarget::new(&gpu.device, (8, 8), COLOR_FORMAT);
    let mut grabber = FrameGrabber::new(&gpu.device, (8, 8), 2);
    assert!(grabber.grab(&gpu.queue, &gpu.device, &target.texture, 0.0));
    assert!(grabber.grab(&gpu.queue, &gpu.device, &target.texture, 1.0));
    assert!(!grabber.grab(&gpu.queue, &gpu.device, &target.texture, 2.0));
    assert_eq!(grabber.collect(&gpu.device, true).len(), 2);
    assert!(grabber.grab(&gpu.queue, &gpu.device, &target.texture, 3.0));
}
