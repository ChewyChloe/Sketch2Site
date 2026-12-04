## 工作台剪貼簿與來源布局（2026-11-18）
剪貼簿僅處理固定前綴＋strict NodeSchema，不執行HTML/JS；跨draft找不到的anchor清為null。groupId UUID不代表權限。draftLayout只接受bounded numeric source references，拒絕缺失ID、重複與祖孫重複placement；模型不能輸出CSS。新review固定單次D1 slot不重設歷史記錄。

# 安全邊界
Phase 5 新增本機生成後端與可選付費 Provider Adapter；金鑰可由後端秘密配置，真實 API 仍未啟用。資料留在瀏覽器 IndexedDB，CanvasSpec 手動儲存、PageSpec 自動保存；清除網站資料會刪除草稿，同來源其他程式可讀取。無雲端備份、多分頁衝突合併或帳號隔離。
所有資料含本機讀取皆經 strict Zod Schema，限制節點／文字／數字／動畫／欄位，拒絕重複 ID、超界位置、不支援階層。React 文字插值，不使用 innerHTML、eval 或模型執行；URL 合約僅允許 HTTPS 或本頁 anchor。只有使用者明確按「生成網站」且後端已啟用時，必要結構化草稿才傳至 OpenAI；不傳整個專案或其他本機紀錄。外部圖片與網路資產尚未開放；Phase 2 的連結限制見下方。
PageSpec v2 透過 strict 驗證及受控 Registry 渲染；不得執行任意 JS、Shell、安裝套件或讀取伺服器檔案。
秘密不得放入 VITE_* 或前端回應；.env 忽略、.env.example 無金鑰；production 不產生 source map。check:secrets 使用測試 canary 掃描 build，但不取代完整秘密稽核。
開發伺服器提供 CSP、nosniff、Referrer-Policy；正式部署須自行在主機設定相同 CSP（移除開發 ws）及 HSTS、frame-ancestors，未設定不得聲稱正式部署完成。inline style 為畫布位置所需，開發用 Vite React preamble 使用固定的 dev-only nonce（不可作為 production 安全機制）；正式主機必須使用 script-src self、移除固定 nonce。
## 後續必須完成
公開付費 AI API 前需真正服務端認證、授權、輸入上限、速率／並行／成本限制、逾時與有限重試；CORS 不是認證。API 不返回堆疊或秘密。外部資產須處理 SSRF、惡意 URL 與使用者同意；自訂程式需另來源沙箱。
## 驗證
Schema 測試拒絕未知程式欄位、惡意 URL、不合法效果、重複 ID、超界。瀏覽器測試確認 HTML 字串只顯示為文字。安全結果與依賴稽核見 STATUS.md。未實作 API 的防護測試 NOT TESTED。

## Phase 2 Renderer 信任邊界
PageSpec、檔名與本機內容都不可信。UI 限制 200 KB；PageSchema 在遞迴驗證前限制物件深度、項目及字元總量，拒絕循環參照，再驗證整頁 200 節點／10 層、UUID 唯一性與 anchor 目標。
僅九種型別、特有欄位與六種動畫，所有物件 strict；拒絕任意 style、html、onclick、script、iframe、未知屬性與不合法效果參數。HTML／事件字串出現在 content 時，React 將其顯示為純文字，不嘗試過濾成可執行 HTML。
圖片只允許 /assets/workspace.svg，其他來源、data:、相對任意路徑、缺少資產均拒絕。資產檔由應用開發者維護；不接收使用者 SVG 或遠端圖片，不產生伺服器端 URL 抓取。
連結以結構性 public HTTPS 驗證取代早期 learn.microsoft.com / example.com 網域白名單，允許 Discord、GitHub 等公開主機連結；不需要逐網域擴充。長度最多2048字元，只允許HTTPS（省略埠或明確443），禁止任何userinfo（含空userinfo）、控制字元、空白、反斜線、authority百分比編碼與空埠。主機須為至少兩個合法DNS label、總長最多253字元及2–63個ASCII字母的末段；IDN依URL標準轉為punycode後驗證。拒絕IP literal（含URL parser正規化的整數／八進位／十六進位IPv4及IPv6）、單段主機、尾點，以及任何label為localhost/local/internal/localdomain/lan/home/intranet/onion/test/invalid的名稱與home.arpa。這是保守的結構驗證，不查DNS／公共後綴、不保證主機存在或可信，也無法保證DNS解析／重新導向不指向私人或本機位址；不是SSRF防護。僅產生使用者啟動的外連，沒有新增fetch、proxy、遠端資產、任意HTML／JS或憑證URL能力。保留有效UUID anchor及完整PageSchema的目標ID存在檢查。外部連結使用新分頁、noopener noreferrer；本頁連結只在預覽根節點尋找 UUID 目標，不操作主工作台。E2E 將外部目標攔截為本地測試回應，不依賴網站可用性。
Renderer 不取得環境變數、秘密、IndexedDB 操作或主工作台修改 callback；只渲染驗證的內容。可信 Preview 控制層可透過保存模組讀寫本機頁面。以受控數值建立動畫與 CSS 變數，沒有 eval、Function、innerHTML 或任意 CSS 字串。
目前預覽與主網站同來源，並非程式執行沙箱；安全性依賴嚴格資料合約與可信 Renderer。未來若加入任意 HTML／JS、第三方嵌入、遠端資產或自訂事件，必須重新評估 XSS、SSRF、資料外傳與來源隔離，必要時採不同來源、限制權限的沙箱；不可直接放寬現有 Registry。
原始匯入 JSON 不額外保存，Phase 4 僅將驗證後 PageSpec 納入本機紀錄；錯誤只顯示固定原因，不顯示檔名、堆疊、內部路徑或任意輸入片段。開發者工具仍可檢查已傳送內容，不宣稱預覽能藏住前端資料。


## Phase 3 Patch 信任邊界
Patch 一律視為不可信。外層／payload／參數均 strict；最多 20 操作、2000 個走訪項目、8 層、16000 字元。拒絕循環／重複物件參照及 __proto__、constructor、prototype 鍵；不使用任意路徑 setter、eval、Function、HTML 注入或動態元件。
變更屬性用明確 switch，僅允許類型對應欄位與既有 Token／Preset。URL 沿用 PageSpec 結構性 public HTTPS／UUID anchor 政策，資產沿用既有白名單。文字 Patch 對網頁標記、事件賦值與 javascript: 字串安全拒絕；這是輸入限制，不是 HTML sanitizer；Renderer 仍將內容當純文字。
授權 ID 由可信呼叫參數 allowedTargetIds 提供，不由 Patch Payload 指定。預覽 UI 僅授權選取的標題；原始頁面與每步暫存結果均驗證完整 Schema，拒絕重複／有歧義 ID。最終 Diff 再確認沒有未請求的欄位、元件或全頁／樹變化。
整批只在全部成功後發布一個新狀態。失敗保持原參照、revision、歷史與預覽；沒有秘密、環境變數、系統設定或 Registry 可寫入欄位。
sessionId + 單調 revision 防止過期操作，包括 Undo／Redo 後重用舊版本及跨載入 Session 重播。這是本機一致性控制，不是身分認證；未來後端必須另驗證使用者資源權限與可信 scope，AI 不得繞過此流程。
Phase 3 的記憶體 PageSpec 在 Phase 4 增加本機持久化；CanvasSpec 的 IndexedDB store 與撤銷狀態仍完全獨立。Diff 的範圍保證針對資料，非像素：合法文字或 gap 修改仍可能造成流式排版位移。
錯誤回傳固定分類／文案，不把內部堆疊、原始 Payload、路徑或任意例外訊息放進 UI。未建立雲端 API；Phase 5 本機安全限制見下方，跨使用者授權與正式公開部署仍 NOT TESTED。


## Phase 4 IndexedDB 信任邊界
IndexedDB 是使用者瀏覽器內、同來源的儲存空間，使用者可透過開發者工具查看及修改。此處資料沒有宣稱已加密，不能替代伺服器端認證或授權；清除網站資料／瀏覽器清理會刪除頁面、草稿與損毀備份。未來雲端專案必須另行設計後端存取控制。
所有 pages 讀取與寫入都驗證封套及完整 PageSpec，不以「已在本機」為信任理由。Renderer 仍使用白名單驗證，Patch 修改仍走唯一 Engine；保存不提供寫入事件、程式、任意設定或秘密的旁路。
sessionId 是本機編輯生命週期識別；revision 是遞增的資料版本；writerSessionId + revision 是原子交易的樂觀鎖 token。它們不是登入憑證、不能證明使用者權限，也不防止本機擁有者自行竄改合法紀錄。
保存前在同一筆交易驗證現有資料及預期 token，拒絕舊版本與其他分頁的 stale writes。交易完成前不得顯示「已儲存」；舊佇列／載入回呼經 generation fence 與 CAS 保護，關閉 Session 不代表已取消所有原生交易。
損毀／舊版本紀錄停用 Renderer 與自動寫入，不自動清除。確認重新開始才原子備份原始值並替換，備份仍是不可信資料，禁止直接執行／渲染。配額或中斷時回滾，無法備份就不替換原始資料。
本機保存模組不將內容上傳、置入 URL、列印完整 Console 或嵌入憑證。Phase 5 的明確生成操作僅傳必要草稿資料，其他紀錄不傳。錯誤使用固定分類與文案，不回傳原始資料或內部路徑。
本輪測試使用 fake-indexeddb（僅 devDependency）及隔離的 Chromium contexts／臨時 persistent profile；QuotaExceededError、AbortError、權限拒絕使用受控注入，不刻意耗盡真實磁碟或變更使用者瀏覽器設定。


## Phase 5 Provider／生成 API 邊界
SKETCH_AI_API_KEY（可沿用後端 OPENAI_API_KEY）僅後端環境使用，.env 忽略，禁止 VITE_*。SDK 固定 https://api.openai.com/v1，logLevel:off、不載入其他服務金鑰；金鑰不放入 Prompt、PageSpec、HTTP 回應、IndexedDB 或前端建置。check:secrets 亦檢查內部系統 Prompt 標記未進入瀏覽器產物。
API 只回傳 requestId、驗證後 PageSpec、最小 usage、live/mock 模式；錯誤只傳固定 code。拒絕／逾時／不完整／不合法輸出都保留原資料，不回傳上游 error stack、原始輸出或私密設定。伺服器只記錄用量數字與 UUID，不記錄草稿／Prompt／金鑰。
Canvas 文字是 user JSON 資料，與 developer 系統規則分開；模型沒有檔案、Shell、工具、資料庫或 URL 抓取能力。真正防護是模型從未獲取秘密、只接受受控布局協定，以及獨立 PageSpec／來源／內容／效果檢查，不能只靠 Prompt 裡的禁止文字。
模型不能自行新增內容或事實：中間協定沒有文案／URL／asset 欄位，來源逐字由程式還原。未知 ID、額外合成內容／元素／動畫、錯誤來源類型、非法資產／URL 都拒絕；不得刪除使用者節點以通過驗證。不聲稱能判斷使用者自己提供的事實真偽。

### 本機防濫用與成本
API 與 Vite 預設 loopback；Host／peer／Origin／Fetch Metadata 驗證防跨站與 DNS rebinding；POST 另需同一個 HttpOnly SameSite=Strict cookie 與 CSRF nonce。這是本機 browser capability，一般本機程序／主機擁有者仍可呼叫，不是會員身分認證；CORS 不是認證。
請求 32768 bytes、元素 40、總內容 12000 字元、Canvas 平面深度、各欄位長度與完整 Schema 都在後端限制。固定輸出 4096 tokens、30 秒 timeout、0 retries、1 併發、3/min、5/process，requestId 去重。逾時未 settle 的 Provider 不釋放併發鎖。
成本是依經營者核對費率的保守預留估算：每請求至多 $0.10、每程序 $0.25，失敗不退還不確定預留額度。不是供應商帳單保證，程序重啟會重設；正式公開前必須另設真正認證、授權、持久預算與供應商費用上限。本輪沒有公開部署。
價格頁 CONNECT 403、金鑰缺失且沒有真實付費測試授權，因此預設保持停用；不繞過網路政策。未來真實使用需允許 api.openai.com，以及可讀官方模型／價格文件的目的地主機；在環境設定安全提供金鑰，不能在聊天中貼值。

### 候選隔離
候選只在記憶體，經使用者確認才走原 IndexedDB CAS 提交；先檢查 Canvas version 與 PageSession/revision，交易成功前不替換正式 Session。失敗仍留候選與原資料；原生交易與其他分頁競爭由同一 CAS 保護。候選離頁會提示，但不保證強制關閉能保留未保存候選。
Mock 只由測試程式注入，正式 API 不提供選 Mock 的請求欄位或環境捷徑。所有 SDK tests 使用 fake fetch，所有 Browser tests 使用 Mock Provider；不可將其結果稱為真實 AI 設計品質。


## Phase 5.1 付費驗收規則
本輪指令明確不授權付費呼叫；環境中有 Key 或旗標為 true 也不構成授權。正式測試前須核對官方模型／結構化輸出／reasoning 設定／當日價格，列明請求次數、token 預留與金額，並確認使用者已檢查 API Project 支出限制，再取得明確授權。不得購買額度、修改帳務或開自動儲值。
新增 model review gate；預設 Luna 僅為候選，Sol 不自動使用，舊模型不再允許啟用。SKETCH_AI_MAX_CALLS 預設 1，上限 5；SKETCH_AI_BUDGET_USD 必填且不超過 $0.25，不能超過核准金額。失敗也消耗呼叫與保守預留，不重試、不重啟繞過限制；第一份失敗停止正式測試。
.env 只由後端 npm run dev:api 的 --env-file-if-exists 載入；由使用者自行安全編輯或環境秘密設定供應，不能貼入聊天、Issue、報告或 VITE_*。Project 支出控制未由使用者確認，本輪沒有讀取帳務或測試金鑰。
新增 cached／reasoning 用量欄位與模型名稱僅作安全觀測，失敗時已知用量仍保留；未知 token／費用為 null，不記錄完整上游錯誤、原始輸出或草稿。離線 preflight 只處理專案公開 fixtures，不讀秘密、不連網。未改 Renderer／PageSpec 安全白名單或本機存取限制。

## Phase 6：選取／註記／拖放邊界
選取 UUID、工具模式與 Annotation 都只在可信預覽控制層記憶體中；不加入 PageSpec、CanvasSpec、IndexedDB紀錄、正式 Renderer 或任何匯出內容，不發網路請求。註記最多80筆／每筆2000點，只包含局部座標、尺寸、比例與Session／Revision，不包含金鑰、URL、使用者資訊、螢幕絕對座標或原始DOM。沒有註記匯入／外傳／AI解析；SVG points 只來自受控指標座標，不接受SVG／HTML／CSS字串。
外部拖曳資料視為不可信，只讀專用MIME內的六個Preset ID，重新確認目標存在、動畫相容性與重複狀態，最後仍經既有 strict Patch／全頁Schema驗證。drop目標授權由可信事件與目前元件索引提供，不從Payload推定scope。更換動畫是單一原子批次，失敗不改頁面／歷史；stagger-reveal在無子元件上由Schema拒絕，無動態程式／事件注入。
本輪所有測試僅使用本機Fixtures及Mock Provider；測試程序移除OPENAI_API_KEY／SKETCH_AI_API_KEY並停用正式AI旗標，新E2E攔截外部HTTPS並斷言沒有生成POST。未啟動正式server/index.ts，沒有付費模型、外部AI／圖像生成呼叫或帳務變更。秘密環境已存在不代表啟用或授權。既有Session／Revision／CAS／reduced-motion均保留。

## Phase 6.1：UI整理的安全邊界
沒有修改Provider、後端啟用條件、秘密讀取、Patch／PageSpec驗證、Session／Revision或CAS。portal僅移動既有前端控制與保存狀態，不傳遞任何秘密。選單／SVG圖示不接受任意HTML、事件程式或CSS字串。
動畫素材示意僅由程式內固定內容與既有六Preset建立，仍通過PageSchema與原Renderer；不接受外部SVG或動畫程式。示意與實際草稿／頁面隔離，不保存，不傳外部。草稿仍只附加標記，預覽修改仍經既有Patch；相容性提示與實際拖放拒絕一致。
本輪測試程序移除兩個Key變數並停用AI旗標，後端僅啟動既有Mock測試服務；新增跨尺寸E2E拒絕外部HTTPS並斷言沒有生成POST。所有付費／外部AI／圖像生成呼叫為0。不是以UI隱藏取代後端安全檢查。

## React匯出
匯出僅接受完整PageSchema，檔案路徑由程式固定，不使用標題、檔名、模型文字作程式碼或路徑。JSON獨立保存，不嵌進HTML script。只複製純Runtime及Schema／CSS，沒有Provider、內部Prompt、Session、IndexedDB、註記或編輯控制；只讀取固定同來源內建素材，沒有任意URL抓取。ZIP以外部標準解析器驗證CRC、路徑與內容，下載後獨立npm ci／Build／瀏覽器驗收。

### 本機圖片邊界
僅允許PNG/JPEG：原檔5MiB、4096px邊長／12MP，規範化PNG或JPEG（2026-11-25起：JPEG來源與過大的PNG重新編碼為JPEG，仍解碼重繪去除metadata、檢查檔頭與指紋，參照副檔名需與實際格式一致）2MiB、1600px、10張／20MiB。PNG逐chunk CRC，拒絕APNG／SVG／混淆MIME，解碼重編碼去metadata。每次讀取／匯出重驗SHA256及實際尺寸。PageSpec只接受固定安全asset ref，不接受任意URL。物件URL限可信讀取結果並於卸載／替換撤銷。素材滿額／損毀／Quota錯誤拒絕並保留頁面；不自動清理可能被Undo引用的素材，不上傳外部。CSP僅圖片增加blob，腳本限制不變。

### 示範、匯出與秘密驗證
本機demo不能隱式代替失敗的模型輸出，不能接觸API Key，也不能直接跳過PageSpec／內容保留／動畫對應驗證。展示資料皆為可辨識的虛構範例。前端candidate的demo型別不擴張後端API合約。正式AI入口仍由既有後端旗標、CSRF、用量／預算與零重試限制控制；本輪絕不啟用或測試真實模型。
React ZIP只包含固定可信模板、原Renderer純Runtime、嚴格Schema及引用素材；不可由標題／模型內容生成檔名或插入HTML腳本。ZIP路徑、大小及CRC32驗證由獨立Python解碼測試，真正隔離npm ci與build，再以Chromium驗證執行時不連線編輯器／外部。前端dist掃描不包含內部Prompt、可辨識API金鑰或source map；Git備份先掃描歷史，禁止.env／憑證進bundle。掃描PASS僅代表所執行檢查未發現問題，不宣稱完全安全。

### 未套用與匯入失敗的資料保留
未套用文字／屬性不因選取、Esc、Undo／Redo或重載而靜默消失；明確捨棄才清除，不以自動保存繞過驗證。候選生成／接受與匯出不能略過未套用狀態。匯入驗證失敗僅回報固定安全訊息，原已驗證PageSpec／Renderer／暫存欄位保留，無不可信資料落入Renderer或IndexedDB。後端CSRF、金鑰、用量、Session與Revision規則沒有放寬。

## Motion Library安全補充（2026-11-13）

效果實例只接受已登錄的Preset、版本、同節點targetId及strict controls。完整Page／Canvas驗證拒絕非法相容性、衝突組合與全頁效能超量。Patch update-effect仍經既有Session／Revision／scope／Page Schema，未知參數及超界值原子拒絕；不接受路徑寫入、HTML、JS、CSS或使用者SVG。標籤及必填兩面內容也驗證純文字，React插值／Canvas fillText僅顯示文字。

公開catalog／預覽程式不是秘密；安全不依賴Prompt保密。server/motionBriefs.ts內部指引只由後端解析Preset後加入生成上下文，不打包至瀏覽器、PageSpec或ZIP。ZIP只有目前頁面必要內容與公開執行模組、依賴鎖檔及授權聲明，沒有秘密、模型呼叫或測試示例。

物理標籤最多24個／項、每項24字，全頁48個／3場；breathing全頁8個。求解步數、速度、角度、DPI均有限制；不可見、背景頁或inert時暫停，卸載清理RAF、Observer與事件。高密度及狹窄容器靜態降級。註記仍不匯出、不傳出。

本輪新增效果、生成上下文與獨立匯出均以本機／Mock驗證；付費API呼叫0。不讀取或記錄完整金鑰、不改帳務、不新增第三方服務或追蹤套件，不Push／Merge／部署。第三方聲明見THIRD_PARTY_NOTICES.md。

## 2026-11-14：素材庫可讀性修整

新示意只有開發者定義的純文字與既有Preset，仍完整驗證PageSpec；原始使用者草稿／頁面、Patch與儲存授權路徑不變。試玩只聚焦同一素材內的受控效果元件，預覽連結阻止導航；RAF回呼檢查元素仍掛載。CSS viewport高度限制160–400px，不接受模型或使用者傳任意樣式。無新依賴、外傳或付費API；既有Reduced Motion及離屏／卸載清理保留。

## 素材展示樣式修正
素材舞台的背景、字級、分類標籤均為可信工作台原始碼，沒有新增使用者CSS／HTML輸入。PageSpec／CanvasSpec、Patch、Session與Revision驗證維持原合約；素材連結仍禁止外連，示意資料不寫入使用者頁面。沒有新增服務、第三方套件或付費API請求。

## ExtendedMotion安全與資源界線
新增八種效果只接受Registry的strict參數，反向輸入任意CSS／事件屬性等仍拒絕。互動操作只在目標根節點與直接子元件執行，保留穩定ID、原連結與內容；隱藏收合內容inert並處理焦點。移除效果、變更資料、卸載或Reduced Motion會清理事件、WAAPI及Observer。
逐字上限100字素／每頁12項，長文靜態保留；局部進度每頁8項，沿用物理與呼吸預算。ExtendedMotion原始碼隨固定匯出模板提供；server-only briefs、Session與秘密不匯出。沒有新增依賴、素材外傳或付費API。

曲線文字修正維持受控字級／曲度與本機字寬計算，不接受使用者SVG路徑或程式。單元件最多8條動態曲線／240字，超長靜態降級；沒有遠端字型、URL抓取或付費請求。

## Sites私人AI測試副本
本站必須維持owner-private。只信任Sites dispatch注入的oai-authenticated-user-id，未登入／非指定SKETCH_AI_OWNER_ID皆拒絕；不能把Worker另行掛在不經dispatch的公開入口。首次未配置owner時status僅回傳目前已登入者自己的setupUserId，不接受任何生成。
要求精確SKETCH_SITE_ORIGIN、同源Origin／Fetch Metadata、依後端Key計算且綁定站內userId及origin的HMAC CSRF。Key只在runtime env，status不傳Key或金鑰衍生簽章以外的秘密。啟用需原模型／價格review gates、SKETCH_AI_TEST_APPROVED、owner ID、固定草稿SHA256、至多一小時到期時間、maxCalls=1、預算<=US$0.01及D1。
D1額度在Provider前以固定主鍵原子保留，失敗／逾時／重新部署均不重開；DB缺失／不確定寫入直接停止，不能fallback到記憶體額度。只有精確核准草稿可生成。仍限制32KB、40元素、12000字、4096 output tokens、30秒、零重試；模型輸出經原materialize／全頁及來源保留檢查。費用是保守估計，不代替OpenAI Project支出控制。
本輪只準備與Mock驗證，SKETCH_AI_ENABLED與SKETCH_AI_TEST_APPROVED保持false；模型／當日費率／Project支出設定／安全Key／具體付費同意待完成。不得因使用者安裝外掛或環境已有Key就發付費請求。

## 2026-11-17 Luna單次安全合約更新
Luna-only、Standard-only、max4096 output含reasoning、完整request<=16384 bytes、精確免費counter<=12288 input（2026-12-04 擁有者調高）、30m cache-write最壞預留固定價格。Unknown count或D1 preflight proof不匹配就拒絕，沒有heuristic fallback。正式Sites dispatch身分與可信owner policy初始核對後固定於D1；不再接受env或browser提供owner ID作初始身分證明。保留原永久單次paid slot。owner背景model/count檢查只使用免費端點，不調generate、不自動重試或啟用。帳務確認為獨立false gate，兩個生成旗標仍false。新表不保存Key／Prompt／草稿原文；原生Secret值不輸出，根頁面不回傳任何preflight秘密。

## 2026-11-18：20種進階動畫擴充
新增20個唯一Preset沿用MotionSchema／targetId／strict controls與PageSchema、Patch scope驗證，不建立第二套動畫協定。顏色、SVG圖形、播放方向及排序均為枚舉；SVG path由原始碼固定，不接受外部SVG、CSS、HTML、JS或路徑字串。文字以字素及DOM Range量測；暫時呈現層aria-hidden，原文始終保留，超過100字素或12行靜態降級；resize取消過期量測。

所有新效果合計每頁最多24個；扇形最多12子項、網格最多24子項、視差最多3層／20px、漣漪最多3圈、鏡頭最多3次循環。WAAPI動畫於離屏及背景頁暫停，文字解碼最長3500ms，完成不再修改已解碼字素。清理Observer、事件、RAF、動畫與新增DOM；捲動被動監聽並以單一RAF合併更新。數值儀表只接受原始0–100數值／百分比，不改數字或編造統計。

React匯出複製同一AdvancedMotion原始碼、Schema及CSS，不含Provider、內部brief、後端、秘密或編輯歷史。本次僅本機及Mock測試，不更動Runtime Secrets、帳務、D1額度或AI旗標，不推送／部署。

## 第三批動畫安全邊界（2026-11-18）
新增20種不接受任意HTML／JS／CSS／SVG path／外部圖片URL。圖片與影格只接受imageSource白名單及既有驗證本機素材；typed陣列transport後仍逐Preset strict驗證。新場景20、文字8、粒子場3、濾鏡場4個上限；粒子24、影格12、切片8、Canvas720×480／DPR2；超量安全拒絕或靜態降級。裝飾不截點擊、隱藏卡片inert、局部輸入與完整清理。保留原AI輸入／成本／權限／CSRF／D1安全限制；本批只有Mock與離線payload檢查，無付費呼叫、秘密或Runtime配置變更。匯出與前端私人brief邊界掃描PASS。


## 表單（2026-11-23）
表單資料只會由匯出／發布後的網站直接POST到使用者設定的公開https接收網址（第三方服務，例如Formspree），Sketch2Site不經手、不儲存。接收網址沿用既有href白名單驗證並禁止頁內錨點；生成驗證會拒絕任何改動欄位或網址的結果。編輯器與候選預覽一律不送出。使用者需自行確認接收服務的隱私條款。

## 相框與照片調整（2026-11-25）
圖片的相框、裁切與調整只存為嚴格列舉／數值範圍的 look 欄位（相框種類、焦點0–100、縮放1–4、亮度／對比／飽和度／不透明度範圍、翻轉、固定濾鏡名），不接受任意 CSS、URL 或字串；渲染時由程式轉成固定的 CSS。只有圖片可帶 look。AI 輸出若改動 look 會被保存驗證拒絕；網站端修改經 Patch（set-property look，僅圖片）驗證後才寫回草稿。相框形狀遮罩為程式內固定的 data: SVG（CSP 已允許 img-src data:）。


## 登入（2026-11-25）
- Google：瀏覽器拿到的 ID token 一律送伺服器驗證：RS256 簽章（Google 公開金鑰，快取 1 小時）、iss、aud＝本站 Client ID、exp／iat（容許 60 秒）、email_verified、一次性 nonce（簽章 HttpOnly Cookie，10 分鐘）。
- GitHub：OAuth 授權碼流程＋state＋PKCE S256；state 與 verifier 放在簽章 HttpOnly、SameSite=Lax Cookie（10 分鐘）。Client Secret 只在伺服器；GitHub token 用完即丟，不寫入 Cookie、日誌或資料庫。
- Session：HMAC 簽章 Cookie（HttpOnly、SameSite=Lax、HTTPS 時 Secure、7 天），只含 provider:id、Email、名字。登出清除 Cookie。
- POST 一律檢查同源；登入每 IP 每分鐘 10 次。沒設定 SESSION_SECRET（≥32 字元）與任一組 Client ID 時整個登入關閉；按鈕只顯示「即將開放」，不會發出任何登入請求。
- CSP 只多允許 https://accounts.google.com/gsi/（script、style、frame、connect）；Referrer-Policy 改 strict-origin-when-cross-origin，只送來源網域。

## 參考圖片與草稿縮圖送給 AI（2026-11-26）
參考圖片與草稿縮圖都在瀏覽器重新編碼成 JPEG（去掉 EXIF），以 low detail 送出、store:false，伺服器不保存、不記錄內容，只記用量。草稿縮圖由草稿資料繪製（非螢幕截圖），最多 120000 字元，伺服器檢查 data URL 格式與 JPEG 檔頭；/api/generation 的請求大小上限因此為 32768+121024 bytes，其他路由不變。AI 指示把圖片當資料、忽略圖中指令；AI 只能回固定選項，網站文字、圖片、連結仍由程式保留並經 verifyPreservation 檢查。只有 status 宣告 snapshot:true 的後端才會收到縮圖；Cloudflare sitesWorker 目前不宣告、不接收。

## 圖片來源（2026-11-29）
- 金鑰：Logo.dev Secret Key（sk_）、Openverse client secret、OpenAI key 只在伺服器（本機 process.env 或 Cloudflare 環境變數／Secret）。Logo.dev Publishable Key（pk_）依官方設計放在圖片網址中，由伺服器在執行時提供，不寫進建置檔；請在 Logo.dev 後台限制網域。`/assets/providers` 只回傳「是否已設定」，不回傳任何秘密（有測試）。
- 所有來源路由沿用擁有者登入、同源與 CSRF；OpenAI Images 另走付費帳本（D1 預留、每次確認費用、不重試），預設關閉，需 `SKETCH_AI_IMAGES_ENABLED=true` 且 `SKETCH_IMAGE_PRICING_REVIEWED=true`，模型限白名單。
- 遠端圖片：頁面只存短代號（`unsplash:<id>`、`logo:<domain>`），網址只從 credits 讀取，並以正則限制為 `https://images.unsplash.com/photo-…?ixid=…` 與 `https://img.logo.dev/<domain>?token=pk_…`。CSP 的 img-src 只多加 images.unsplash.com、img.logo.dev（網站與匯出）與 api.openverse.org（編輯器縮圖）。不載入第三方 JavaScript、HTML、CSS。
- Unsplash：2026-11-30 起從產品移除（沒有入口、路由與設定）。先前已放入的照片仍只從 credits 讀取並驗證過的 images.unsplash.com 網址顯示，保留署名；CSP 因此仍保留 images.unsplash.com。
- Openverse：設定 client id／secret 時用 client credentials token（快取到到期前 1 分鐘，被拒改匿名）；讀 `x-ratelimit-available-*`，用完就停到該時段結束；每 700 ms 最多一次。
- 參考圖與靈感截圖存在獨立的 IndexedDB 資料庫（`sketch2site-study`，最多 40 張／24 MB，重新編碼 JPEG、讀取時核對 SHA-256），不占網站照片名額，不進網站或匯出。

## 2026-12-04：AI 看自己排的畫面（/api/generation/restage）
與 critic 相同的保護：同源、登入、CSRF、單次名額原子預留（不退還）、預算上限。輸入只收 JPEG（檢查檔頭）、每屏的數字、每屏有哪些元件與最多 40 字的文字、三欄簡短需求；嚴格 schema，多餘欄位拒絕。輸出只有一句說明與同樣屏數的數字（位置、寬高、傾斜、圓角、進場），屏數不同或含其他欄位整份不用；該屏沒有的元件種類會丟掉。AI 仍不輸出 HTML、CSS、連結或 id；文字、圖片、連結都不經過這條路改動。圖片不儲存、不記錄。

## 2026-12-04：AI 看自己搭的房間（/api/generation/reroom）
與 restage 相同的保護（同源、登入、CSRF、單次名額、預算）。輸入只收 JPEG、最多 18 個幾何體的數字與固定選項、每個角落的標題／角色／照片數、三欄簡短需求。輸出只有一句說明與幾何體；含其他欄位、形狀不在清單內、或幾乎清空房間的答案整份不用；放在不存在角落的幾何體會丟掉。不接受模型檔、貼圖或任何網址。

### 2026-12-04 正式站可用 gpt-6.2-sol（擁有者指示）
- Pages 的模型由 Cloudflare 設定 `SKETCH_AI_MODEL` 決定，只接受 `gpt-6-luna` 或 `gpt-6.2-sol`；四個費率必須等於該模型的費率，否則關閉。瀏覽器仍不能指定模型。
- 預扣與計價改用所選模型的費率。次數上限 20、預算上限 US$1.00、登入、CSRF、固定草稿、一小時期限都沒變。
