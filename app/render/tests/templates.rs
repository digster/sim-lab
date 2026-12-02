//! The shader templates `simlab_core::scaffold` creates compile and render
//! a picture (not a flat colour) as soon as they are created.

use std::path::Path;

use simlab::gpu::Gpu;
use simlab_core::Library;
use simlab_core::params::ParamValues;
use simlab_core::scaffold::{Template, create_algorithm, create_experiment};
use simlab_render::snapshot::render_shader;

#[test]
fn shader_templates_compile_and_render() {
    let root = tempfile::tempdir().unwrap();
    let exp = create_experiment(root.path(), "Templates", "", &[]).unwrap();
    let shaders = [
        Template::GlslFullscreen,
        Template::WgslFullscreen,
        Template::GlslMesh,
        Template::GlslBuffers,
    ];
    let ids: Vec<String> = shaders
        .iter()
        .map(|t| create_algorithm(&root.path().join(&exp), &t.info().label, *t, Path::new("/sdk")).unwrap())
        .collect();

    let library = Library::scan(root.path()).unwrap();
    let gpu = Gpu::new_headless("template tests").expect("a Metal device");
    for (template, id) in shaders.iter().zip(&ids) {
        let algorithm = library.algorithm(&exp, id).unwrap();
        let image = render_shader(&gpu.device, &gpu.queue, algorithm, (160, 100), 1.5, &ParamValues::new())
            .unwrap_or_else(|e| panic!("{template:?}: {e}"));
        let lum: Vec<u32> = image
            .rgba
            .chunks(4)
            .map(|p| u32::from(p[0]) + u32::from(p[1]) + u32::from(p[2]))
            .collect();
        let (min, max) = (lum.iter().min().unwrap(), lum.iter().max().unwrap());
        assert!(max - min > 40, "{template:?} renders an almost flat image");
    }
}
