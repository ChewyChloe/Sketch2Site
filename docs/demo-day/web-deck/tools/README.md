# 小人模型處理

原始檔：`../girl character 3d model.zip`（Tripo 匯出，約 100 萬頂點、78 根骨頭、三段動畫）。
網頁用的 `../a/girl-rig.glb`（約 1.3 MB）這樣產生：

```bash
npx gltf-transform weld in.glb w.glb
npx gltf-transform simplify w.glb s.glb --ratio 0.012 --error 0.01
npx gltf-transform resample s.glb r.glb
npx gltf-transform resize r.glb girl.glb --width 1024 --height 1024
node keepwalk.mjs girl.glb girl-rig.glb
```

只保留 walk 動畫；其他手勢由 index.html 每一幀直接擺骨頭。
