# MCP 1.5 FINAL SAFETY REVIEW / Portal

2026-12-13 JST / STELLA。最終合格・本番承認はNEXUSが判断する。

基準 `729f423baefe7b86703d2ae175c1d8ebc8d64f47`、実装固定SHA `b666a3b3560c77bd8a1b67eda47970e9fb829e24`。保存先 `development/mcp-1-5-diagnostics`。本体実装固定SHAは `4d318837b855acc269b08d09a3ce5fd67c33839d`。

ANN-03対応：所有者・ロック・本体保存のguardを重要なawait、token取得、fetch、meta/body、journal書き込みへ伝達。IndexedDBの同一readwrite transaction内でguard付きcompare-and-swapを行い、再読する。ネイティブロックrequestの拒否時にもリースを失効させる。魔王のPUT確定は同一operationId・revision・本文を照合し、未確認はpendingのままにする。旧SDKを識別できるよう、atomic journal CASがある場合だけsafetyVersion 2を広告する。

基準で、ネイティブlock steal後に古いcallbackが模擬PUTを続けpendingを消す失敗を再現した。改修後の実ブラウザーSDK試験はPUT 0、pending保持。実Firebaseへの通信ではなく、認証とHTTPを模擬した試験である。

固定SHAをGitHubから再取得したNode 22.22.0で、既存25件と追加53ケースが全成功。`tests/results/mcp-async-safety.json`参照。本体との接続26ケース、実SDK／IndexedDB／Web LocksのChromium試験等は本体の`MCP_1_5_FINAL_SAFETY_REVIEW.md`と`tests/results/final-safety-review/`に保存する。

Firebase Rules、wire format、保存キー、bulk、receipt、ランキングは変更していない。EmulatorとWebKitは取得403で未検証、iPhone Safariは手順のみ。main統合、本番／previewデプロイ、実データ使用、実Firebase／ランキング書き込みは行っていない。本体とguard対応SDK v2を組み合わせたリリース判断は別工程とする。
