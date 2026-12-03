# 小人模型處理

原始檔：`../girl character 3d model.zip`（Tripo 匯出，約 100 萬頂點、78 根骨頭、三段動畫）。
網頁用的 `../a/girl-rig.json`（glTF，緩衝區內嵌）與 `../a/girl-tex*.jpg` 這樣產生：

```bash
npx gltf-transform weld in.glb w.glb
npx gltf-transform simplify w.glb s.glb --ratio 0.012 --error 0.01
npx gltf-transform resample s.glb r.glb
npx gltf-transform resize r.glb girl.glb --width 1024 --height 1024
node keepwalk.mjs girl.glb girl-walk.glb
npx gltf-transform copy girl-walk.glb sep/girl-rig.gltf   # 再把 .bin 以 base64 內嵌、貼圖改名 girl-tex0..2.jpg
```

只保留 walk 動畫；其他手勢由 index.html 每一幀直接擺骨頭。

# 三種輸出

- `../index.html` + `../a/`：Claude 網頁版的原始檔（改這一份）。
- `../site/`：獨立站，`build-site.py` 產生，由 Deploy web deck 流程上傳到 sketch2site-deck.pages.dev。
- `../Sketch2Site-deck.html`：單一檔案離線版，`build-single.py` 從 `../site/` 打包，雙擊即可播放。
