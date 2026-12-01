//! TypeScript web sketches: types are stripped, nothing is type-checked.
//!
//! The browser engine runs JavaScript only, so when a sketch file ending in
//! `.ts` or `.mts` is served to its worker (the `lab://` web route), it is
//! turned into JavaScript here with oxc: types, interfaces and `import type`
//! go, enums become objects. Imports between `.ts` files keep their names and
//! are served the same way.
//!
//! The output is reformatted, so it carries an inline source map back to the
//! `.ts` file; the sketch worker uses it to report runtime errors at the
//! right line. Syntax errors are reported here, as `file:line:column`.

use std::path::Path;

use oxc::allocator::Allocator;
use oxc::codegen::{Codegen, CodegenOptions};
use oxc::diagnostics::OxcDiagnostic;
use oxc::parser::Parser;
use oxc::semantic::SemanticBuilder;
use oxc::span::SourceType;
use oxc::transformer::{TransformOptions, Transformer};

/// A TypeScript file that could not be turned into JavaScript.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("{file}:{line}:{column}: {message}")]
pub struct TypeScriptError {
    pub file: String,
    pub line: u32,
    pub column: u32,
    pub message: String,
}

/// Whether `name` is TypeScript the web runtime strips (not a `.d.ts`,
/// which only declares types and is never imported at run time).
pub fn is_typescript(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    (lower.ends_with(".ts") || lower.ends_with(".mts")) && !lower.ends_with(".d.ts")
}

/// 1-based line and column (in characters) of byte `offset` in `source`.
fn line_column(source: &str, offset: usize) -> (u32, u32) {
    let before = &source[..offset.min(source.len())];
    let line = before.matches('\n').count() as u32 + 1;
    let column = before.rsplit('\n').next().map_or(0, |l| l.chars().count()) as u32 + 1;
    (line, column)
}

fn locate(name: &str, source: &str, error: &OxcDiagnostic) -> TypeScriptError {
    let offset = error
        .labels
        .as_ref()
        .and_then(|labels| labels.first())
        .map_or(0, |label| label.offset());
    let (line, column) = line_column(source, offset);
    TypeScriptError {
        file: name.to_owned(),
        line,
        column,
        message: error.message.to_string(),
    }
}

/// `source` (the file `name`, a path relative to the algorithm folder) as
/// JavaScript, with an inline source map back to it.
pub fn strip_types(name: &str, source: &str) -> Result<String, TypeScriptError> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, SourceType::ts().with_module(true)).parse();
    if let Some(error) = parsed.errors.first() {
        return Err(locate(name, source, error));
    }
    let mut program = parsed.program;
    let scoping = SemanticBuilder::new().build(&program).semantic.into_scoping();
    let transformed = Transformer::new(&allocator, Path::new(name), &TransformOptions::default())
        .build_with_scoping(scoping, &mut program);
    if let Some(error) = transformed.errors.first() {
        return Err(locate(name, source, error));
    }
    let generated = Codegen::new()
        .with_options(CodegenOptions {
            source_map_path: Some(Path::new(name).to_owned()),
            ..CodegenOptions::default()
        })
        .build(&program);
    let mut code = generated.code;
    if let Some(map) = generated.map {
        code.push_str("\n//# sourceMappingURL=");
        code.push_str(&map.to_data_url());
        code.push('\n');
    }
    Ok(code)
}

/// JavaScript that fails to load with `error`, for serving in place of a
/// file that did not compile: the worker shows the message as it is.
pub fn failing_module(error: &TypeScriptError) -> String {
    let message = serde_json::to_string(&error.to_string()).unwrap_or_else(|_| "\"TypeScript error\"".into());
    format!("const error = new SyntaxError({message});\nerror.name = \"SketchCompileError\";\nthrow error;\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        assert!(is_typescript("main.ts"));
        assert!(is_typescript("src/sim.MTS"));
        assert!(!is_typescript("lab.d.ts"));
        assert!(!is_typescript("main.js"));
    }

    #[test]
    fn types_are_stripped_and_enums_kept() {
        let source = "import type { Lab } from \"./lab\";\nimport { step } from \"./sim.ts\";\n\ninterface Drop { x: number; y: number }\nenum Mode { Rain, Calm }\nlet drops: Drop[] = [];\n\nexport function draw(lab: Lab): void {\n  const mode = Mode.Rain as Mode;\n  step(drops!, mode);\n}\n";
        let js = strip_types("main.ts", source).unwrap();
        assert!(
            !js.contains("interface") && !js.contains(": Lab") && !js.contains("import type"),
            "{js}"
        );
        assert!(js.contains("from \"./sim.ts\""), "imports keep their names: {js}");
        assert!(js.contains("Mode[\"Rain\"]") || js.contains("Mode.Rain"), "{js}");
        assert!(js.contains("export function draw(lab)"), "{js}");
        assert!(js.contains("//# sourceMappingURL=data:application/json;"), "{js}");
    }

    #[test]
    fn syntax_errors_point_into_the_file() {
        let error = strip_types("src/sim.ts", "let a = 1;\nlet b: number = ;\n").unwrap_err();
        assert_eq!(
            (error.file.as_str(), error.line, error.column),
            ("src/sim.ts", 2, 17),
            "{error}"
        );
        let module = failing_module(&error);
        assert!(
            module.contains("SketchCompileError") && module.contains("src/sim.ts:2:17"),
            "{module}"
        );
    }

    #[test]
    fn lines_and_columns_count_characters() {
        assert_eq!(line_column("ab\ncdé\nf", 0), (1, 1));
        assert_eq!(line_column("ab\ncdé\nf", 3), (2, 1));
        assert_eq!(line_column("ab\ncdé\nf", 8), (3, 1));
    }
}
