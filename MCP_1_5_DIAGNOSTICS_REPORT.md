# MCP 1.5 ポータル連携差分

2026-12-13 JST / STELLA

基準：`ce70b476cacffbf04835af29c92693e0bc2cbbe2`。実装固定SHA：`8d1f95d528ba4d6a9071d629c521cba93adf29b8`。開発ブランチ：`development/mcp-1-5-diagnostics`。mainへ統合していません。

- Cloud coreに、journalや遠隔を変更せず、確定遠隔／journal base／pendingを区別して返すinspectを追加。
- Cloud SDKの同期的assertOwnerを公開。Portal SDKにも、非同期処理の完了後から最終書き込みまでの認証変更を検出するassertPortalOwnerを追加。
- 魔王の「個別に確認」を本体の独立診断画面へ変更。名前null時の表示を修正し、プロフィールの自動更新やUIDの推測を行わない。
- BETA_PENDING、bulk処理、receipt、Firebase Rules、ランキング定義・集計は変更しない。

GitHubから実装固定SHAを新規cloneして、既存6試験ファイル＋`tests/mcp-diagnostics.test.mjs`の25件をNode 22.22.0で再実行、全成功。Firebase依存は模擬し、実Firebase・ランキング・観戦には接続していない。実装全体の結果は本体開発ブランチの`MCP_1_5_IMPLEMENTATION_REPORT.md`と`tests/results/fixed-portal-native.txt`を参照。

既存Rules Emulator試験は、ローカルdemo環境用配布jarの取得が通信ポリシーによる403で未実行。このためMCP 1.5の総合合格は保留。本番・previewのデプロイ、個別復旧、実データの登録は行っていない。本体とこのSDKを組み合わせるリリース判断は、別途のレビュー・承認に委ねる。
