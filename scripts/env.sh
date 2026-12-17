mkdir -p ../temporary ../dependencies/{cargo,npm,opencore} ../cache/{npm,clang,vite} ../build
export EVY_HOME="$(cd .. && pwd -P)"
export CARGO_HOME="$EVY_HOME/dependencies/cargo" RUSTUP_HOME="$EVY_HOME/toolchains/rustup" CARGO_TARGET_DIR="$EVY_HOME/build"
export npm_config_cache="$EVY_HOME/cache/npm" npm_config_prefix="$EVY_HOME/dependencies/npm" TMPDIR="$EVY_HOME/temporary/" XDG_CACHE_HOME="$EVY_HOME/cache"
export PATH="$EVY_HOME/toolchains/utilities:$EVY_HOME/toolchains/node/bin:$EVY_HOME/toolchains/rust/bin:$CARGO_HOME/bin:$PATH"
export PLAYWRIGHT_BROWSERS_PATH="$EVY_HOME/cache/playwright" MACOSX_DEPLOYMENT_TARGET=12.0
export CARGO_HTTP_TIMEOUT=120 CARGO_NET_RETRY=5
export npm_package_config_node_gyp_devdir="$EVY_HOME/cache/node-gyp" npm_package_config_node_gyp_nodedir="$EVY_HOME/toolchains/node" CLANG_MODULE_CACHE_PATH="$EVY_HOME/cache/clang"
