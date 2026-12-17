fn main() {
    #[cfg(feature = "visual-qa")]
    {
        println!("cargo:rerun-if-changed=../scripts/visual.m");
        cc::Build::new()
            .file("../scripts/visual.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("visual");
    }
    tauri_build::build()
}
