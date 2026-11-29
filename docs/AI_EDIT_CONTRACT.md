# AI 修改的輸出契約與驗證（2026-11-29）

## 契約

- 網站註解、框選、草稿 AI 修改共用 `/api/generation/rewrite`。
- 模型收到的是 strict structured output（`src/editOps.ts` 的 `editJSONSchema`），伺服器用同一個 zod schema（`EditAnswerSchema`）驗證。兩者由同一份定義產生，不會不一致。
- 回答分三部分：
  - `requirements`：把每則註解拆成逐項要求（文字、字級、顏色、圖片、圖片大小、欄數、間距、動畫、新增、刪除、移動）。
  - `ops`：明確的操作，每個都帶註解編號 n、目標 ref 與允許的欄位。
    - set_text、set_text_style、set_image、set_columns、set_style、set_motion、add、remove、move。
  - `notes`：一句摘要，或看不懂時的反問與選項。
- 模型不再回傳整棵區塊樹。舊格式的回答仍能讀取（重放既有紀錄與相容），走原本的檢查。

## 受信任程式碼的檢查（依序）

1. 格式：strict schema，不符即 INVALID_OUTPUT，不自動重試。
2. 範圍：操作必須在該註解的區塊內。框選或群組（`scope`）時，只能改選取的元件；排版類操作可作用在包含它們的容器。
3. 型別：文字只改標題、段落、按鈕；欄數只改網格；圖片只能用網站上已有的圖片；按鈕只能用已有連結。
4. 內容：不可只是重複使用者的指示（`echoesInstruction`），不可含網址、HTML。
5. 鎖定：版面、文字、素材、動畫鎖定的部分不可改。
6. 套用後整體檢查（`finishSection`）：容器關係、草稿排列相容、schema、鎖定、圖片來源。不通過時整區不套用，並回報原因。
7. 被拒絕的每個操作都以 `refused` 回傳，畫面上寫「未套用：原因」。

## 畫面驗證（`src/noteLayout.ts`）

套用後等畫面重新繪製，逐項檢查：

- 區塊在畫面上是否有變化。
- 要求的欄數，用元件的實際位置判斷。
- 要求放大的圖片，比較實際寬度，至少大 5%。
- 要求的動畫：每個項目都要有可新增的進場動畫，主題原有的圖片揭露不算。
- 字級方向：要求放大但 AI 給的字級小於目前畫面上的大小時，改成比目前大，並且不超過欄寬（`sizeTowardAsk`）。

結果處理：

- 完全沒有變化：復原。
- 部分完成：保留看得到的部分，逐項列出未完成。
- Visual Critic 的修正：要有某一區畫面改變才算「已確認改善」。保留構圖的網站不提供版面類修正。

## 回歸測試對照（本輪真實 AI 失敗）

| 失敗 | 測試 |
|---|---|
| notes 包在 section 裡、混在 children 裡 | sectionRewrite.test.ts「lifts summaries…」 |
| 空白 sections | editOps.test.ts、draftAiEdit.test.ts「says plainly when the AI claims a change but returns none」 |
| 非法欄位、文字樣式放在 style | sectionRewrite.test.ts「moves size and colour from style into text」 |
| 缺少 notes | sectionRewrite.test.ts「keeps a valid section when the model leaves out its summaries」 |
| 多選範圍錯誤 | editOps.test.ts「refuses an operation outside the selection」、server/rewrite.test.ts 最後一項、noteChecks.test.ts keepOutside |
| 不相容的動畫（依序淡入在草稿排列下） | sectionRewrite.test.ts「turns the stagger into fade-ins」、editOps.test.ts 兩欄＋依序淡入 |
| 圖片網格排列錯誤（說兩張一排仍三張） | editOps.test.ts（同步更新區塊排列）、noteLayout.test.ts「reads 六張…兩張一排」 |
| 修改文字後破壞構圖 | layoutTools.test.ts「keeps a grouped row together」 |
| AI 說完成但沒有改 | ai-requirements.spec.ts、draftAiEdit.test.ts |
| 放大方向錯誤 | noteChecks.test.ts「bigger means bigger than it is drawn now」「caps the raised size」 |
| 「圖放大」誤判成字放大 | noteChecks.test.ts「bigger pictures are not bigger words」 |
| 智慧補全改到使用者標題 | smartFill.test.ts「an author's title that matches a template title」 |
| 使用者指令被當成文案 | editOps.test.ts「the instruction echo check」 |
| Critic 聲稱改善但畫面沒變 | criticVerify（root probe 需畫面改變）、designPatch.test.ts「critic fixes on a kept layout」 |

正規化（`normalizeRewriteAnswer`）只處理舊格式中可以明確判斷的位置錯誤，不補造內容。新格式由 strict schema 保證結構。
