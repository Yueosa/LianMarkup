#[cfg(target_arch = "wasm32")]
mod browser {
    use std::cell::RefCell;
    use std::sync::LazyLock;
    use syntect::highlighting::ThemeSet;
    use syntect::parsing::SyntaxSet;

    static SYNTAXES: LazyLock<SyntaxSet> = LazyLock::new(SyntaxSet::load_defaults_newlines);
    static THEMES: LazyLock<ThemeSet> = LazyLock::new(ThemeSet::load_defaults);

    thread_local! {
        static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
        static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    }

    // JavaScript writes into this buffer before calling render.
    #[unsafe(no_mangle)]
    pub extern "C" fn prepare_input(len: usize) -> *mut u8 {
        INPUT.with_borrow_mut(|input| {
            input.resize(len, 0);
            input.as_mut_ptr()
        })
    }

    // The returned buffer remains valid until the next render.
    #[unsafe(no_mangle)]
    pub extern "C" fn render() -> *const u8 {
        INPUT.with_borrow(|input| {
            let source = String::from_utf8_lossy(input);
            let document = lianmarkup::parse(&source);
            OUTPUT.with_borrow_mut(|output| {
                output.clear();
                serde_json::to_writer(&mut *output, &document)
                    .expect("the document contains only JSON-compatible values");
                output.as_ptr()
            })
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn highlight() -> *const u8 {
        INPUT.with_borrow(|input| {
            let highlighted =
                serde_json::from_slice::<(String, String)>(input)
                    .ok()
                    .and_then(|(language, code)| {
                        let syntax = SYNTAXES.find_syntax_by_token(&language)?;
                        syntect::html::highlighted_html_for_string(
                            &code,
                            &SYNTAXES,
                            syntax,
                            &THEMES.themes["base16-ocean.dark"],
                        )
                        .ok()
                    });
            OUTPUT.with_borrow_mut(|output| {
                *output = highlighted.unwrap_or_default().into_bytes();
                output.as_ptr()
            })
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn output_len() -> usize {
        OUTPUT.with_borrow(Vec::len)
    }
}
