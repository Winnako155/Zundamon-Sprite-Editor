/* 自定义立绘的结构脚本
   openExternalSpriteWithLayers 会按 config.structureScript 动态加载结构脚本，
   加载完再按图层路径回填图片。这里把控制权交给 zse-custom-sprite.js，
   由它按 PSD 的图层组现场生成勾选列表。 */
if (typeof window.zseBuildCustomStructure === "function") {
    window.zseBuildCustomStructure();
}
else {
    showDialog("导入失败", "自定义立绘模块没有加载，请检查 res/js/zse-custom-sprite.js 是否存在。");
}
