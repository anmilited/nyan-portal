# HYPER NEET GAMES 共通ゲーム開発・連携規格 v1.1
更新日: 2026-12-04 JST
管理: にゃんげーむ！総合管理室 / ポータル管理室
正式参照先: https://github.com/anmilited/nyan-portal/blob/main/GAME_INTEGRATION.md

## 1. 目的・適用範囲
新作・既存作品の開発時に共通プレイヤー認証、ランキング、観戦、クラウドセーブ、端末間同期、公開運用を初期設計から組み込むための上位規格。作品固有の企画・UI・ゲーム性は個別 MASTER_SPEC.md に従う。共通機能は個別作品の仕様に合わせて実装するが、共通プロトコルを独自変更しない。
- 現在のクラウド同期対象: jara / pazu / cross / hunt / cube / dungeon の6作品。rhythm / neko-punch 等の未登録作品は追加承認・登録・検証後に有効化する。新作が自動的に登録されるわけではない。
- ゲストプレイは維持する。認証できない場合に登録済みデータをゲストデータで上書きしない。通信断で安全に続行できない保存処理は停止し、状態表示・再試行・復旧手段を提供する。
- 既存ゲーム、対戦用Firebase、プレイヤーUID、ランキング、観戦、旧端末データを破壊しない。総合管理室の承認なしに共通SDK、Firebase本番ルール、既存データ、料金プラン、他作品を変更しない。

## 2. 開発開始時に必ず読む最新版
毎回添付する必要はない。GitHub連携でこのファイルの main を取得し、以下の関連仕様と実際のコードを確認する。取得したコミットSHAを開発報告に記載する。取得できない場合は推測で実装せず報告する。
- [観戦連携規格](./SPECTATE_INTEGRATION.md) / [観戦SDK](./spectate-sdk.js)
- [クラウドセーブ技術規格](./CLOUD_SAVE_INTEGRATION.md) / [SDK](./cloud-save-sdk.js) / [スロット定義・CASコア](./cloud-save-core.mjs)
- [プロフィール型アダプター](./cloud-profile-bridge.mjs) / [大容量・ネイティブ保存型アダプター](./cloud-advanced-bridge.mjs)
- [一括移行レジストリ](./cloud-bulk-legacy.mjs) / [一括移行コア](./cloud-bulk-core.mjs) / [移行済み記録](./cloud-bulk-receipts.mjs) / [共通UI](./cloud-bulk-ui.mjs)
- [プレイヤー・ランキングSDK](./portal-sdk.js) / [Firebaseルール](./database.rules.json) / [ポータル実装](./index.html)
- [Phase4b QA記録](./CLOUD_SAVE_PHASE4B_QA.md) / [公開検証](https://github.com/anmilited/nyan-portal/actions)
古い個別規格・QA文書の Phase、開発ブランチ、公開保留、未実行という記述は当時の記録。現行のリリース状態は本書と最新コード・実行結果で確認する。API・許可される値・DBパスは現行SDKとルールが正本。不整合は総合管理室に報告する。

## 3. 共通プレイヤー認証
- GitHub Pages の同一オリジン https://anmilited.github.io/ を利用し、Firebaseアプリ名 nyan-portal-player と認証永続化を共有。管理者アプリは使わない。
- 既存ポータルの4桁ID・ニックネーム・内部Auth UIDを使用。ゲーム独自のIDを新規発行しない。4桁IDや認証トークンをURL、ランキング、観戦、ログ、セーブに含めない。
- UIDをプレイ開始時に固定し、アカウント切替後の送信は中止。ポータルから戻ったときにプロフィール再取得。登録リンク https://anmilited.github.io/nyan-portal/ を用意する。
- ゲストと登録済みUIDのセーブは分離する。4桁ID認証は身内運用向けであり、外部大規模公開の強固な認証ではない。

## 4. ランキング
```js
const portal = await import('https://anmilited.github.io/nyan-portal/portal-sdk.js');
const player = await portal.getPortalPlayer();
const resultId = portal.newResultId(); // 開始時に確定しセーブへ保存
// 正常終了時の例。実際には承認済み game / metric を使う。
if (player) {
  const r = await portal.submitResult({
    game: 'pazu', metric: 'endless_score',
    value: finalScore, resultId, playerUid: player.uid
  });
  // saved / duplicate / guest_or_changed
}
```
- SDK取得・送信をtry/catchで囲み、失敗時に結果画面を破壊しない。同じUID、resultIdで再送。IDは8〜100文字の英数字・ハイフン・アンダースコア。リロード・中断再開で再発行しない。オンライン対局では安定した対局IDを使用し、各本人の結果だけを送信する。
- 値は整数。勝利・クリア回数は1回ごとに1。敗北、キャンセル、観戦を勝利にしない。到達・進捗指標は承認された送信条件に従う。
- 旧ローカル記録の移行はランキングイベントの一括送信ではない。過去の結果を新規ランキングに二重計上しない。
- 新作の game ID、metric、集計方式（最大/最小/合計）、整数範囲、送信条件を企画段階で登録依頼する。最新のSDK・ルール・ランキングカタログの整合を確認。

## 5. リアルタイム観戦
- 公開初期OFF、明示ON/OFF、停止可能。ソロ/CPUは本人、オンラインは全参加者同意・ホストのみ送信。未登録は公開・観戦不可。公開中のゲームはポータルに掲載。
- spectate-sdk.js の startBroadcast / update / stop、parseWatchLink / watchBroadcast を使用。観戦リンク ?watch=<session>&host=<uid> は通常ゲーム開始・認証ゲート・セーブ処理より先に分岐し、読取専用UIとする。
- 公開用の描画状態だけをスキーマ付きで抽出。隠し情報、正解、乱数、未探索情報、手牌、所持品、認証情報、内部セーブ全体を送らない。受信側でも型・サイズ・値を検証。
- 現行SDKの目安: 変更フレーム最大約1秒に1回、16,000文字上限、20秒メタ更新、90秒の有効期限。開始・終了競合、通信断、公開撤回に対処。観戦者はゲーム操作、対戦参加、保存、得点送信を一切しない。
- 観戦は現在 jara / pazu / cross / cube / dungeon が登録済み。cubeは魔王進捗、dungeonは探索・ボス戦の簡易描画。hunt等の未対応作品は独自に登録済みと扱わない。新作はモード別に適切な公開範囲を提案し、総合管理室で登録。

## 6. クラウドセーブ・端末間同期（NYAN CLOUD SYNC）
### 6.1 保存設計
- ローカルの耐久保存を先に行い、認証済みUID別クラウド領域へ同期。ゲームの状態を毎フレーム送らない。settings、records、進行中run等の小さな独立スロットを設計し、各スロットの容量上限とJSONスキーマ、保存トリガー、復元地点を定義する。
- 既存のクラウド保存先は cloudSaves/v1/{uid}/{game}/{slot}/{meta,body}。metaはrevision、operationId、schemaVersion、status。bodyは同じmetaとJSON文字列payload。スロットの原子的PUT、revision+1、本人限定、許可リスト、未知フィールド拒否をルールで検証。親パス一括読取・無制限スロット・直接削除は不可。
- メタだけを確認し、revisionが変化した場合に本体を取得。IndexedDBジャーナル、Web Locks、CAS、操作IDによるACK確認を共通SDKで利用。日時の新旧だけで勝者を決めない。別UIDの書込を禁止する。
- 有効なセーブは起動・メニュー・再開等の安全地点で適用し、プレイ中のメモリを突然上書きしない。未同期・競合・オフライン・容量超過・認証切替の表示を設ける。confirmed以外を成功扱いしない。
```js
const {openCloudSave} = await import('https://anmilited.github.io/nyan-portal/cloud-save-sdk.js');
const sync = await openCloudSave({game:'cross'}); // 登録済みgameの例
if (sync) {
  let s = await sync.hydrate('normal');
  // hydrateのstatus、record、token、既存の未送信記録を検証してから開始
  // 実際の保存イベントでのみ、検証済みデータをstageする
  s = await sync.stage('normal', {
    expectedToken: s.token, payload: JSON.stringify(validatedGameState),
    status: 'active'
  });
  s = await sync.flush('normal');
  // synced を確認。pending 等は未確定。終了時は sync.close()
}
```
このコードはAPIの説明であり、起動時に空の初期状態を書き込む実装例ではない。新作のgame/slotを登録するまで openCloudSave は INVALID_GAME 等で拒否する。
### 6.2 データ整合性
- 設定、記録、途中再開、解放、報酬を分離して設計。既存ランID・結果IDを維持し、再開・再送で報酬や回数を増殖させない。履歴は一意のイベントIDで重複排除。最大値/最小値/集合の意味が明確な項目だけ自動マージする。旧累計値を安易に加算しない。
- クリア・死亡・リセット・破棄は小さなtombstone等で確定し、古い端末の状態復活を防ぐ。必要な記録の確定後に終了状態を送信する。複数スロットのクライアント順序制御はサーバーの原子的トランザクションではない。
- 競合時に無条件上書きしない。元データの保持、バックアップ、明示選択、アーカイブ、復旧の導線を用意。UID、型、範囲、スキーマバージョン、ゲーム固有の整合を検証。Map/Setやシード等のネイティブ表現を維持。
- 現行オンライン対戦中のルーム状態は既存対戦システムに任せ、クラウドセーブに転送しない。観戦・ランキング待ちキュー・デバッグ・秘密情報・無関係なlocalStorageは保存対象外。
### 6.3 大容量・無料枠
- 通常のflushはスロット単位で30秒以上間隔。アダプターは約31秒のデバウンス等でまとめる。確定・終了・明示同期等の必要時だけcritical。クラウドセーブの常時リスナー、ポーリング、1操作1通信を禁止。
- RESTの silent PUT、メタと本体分離を維持。ローカル大容量保存は可逆圧縮・チェックサム・上限付き展開を検討。現行cube/dungeonの圧縮は端末内の容量対策であり、クラウド通信量を圧縮する仕組みではない。
- 現行29スロットのバイト上限はCLOUD_SLOTSが正本（dungeon adventure 4,000,000バイト、ネイティブ3,500,000文字、cube maou 1MiB、tombstone 4096バイト等）。新作は実データ最大サイズ・長期イベント履歴・頻度を計測し、上限を勝手に拡大しない。肥大化に備え安全な分割・履歴圧縮を設計。
- Firebase Spark無料運用を原則とし、既存認証/対戦/観戦/ランキングの通信も含め評価。従来の設計目安はRTDB保存1GB・月間ダウンロード10GB・同時接続100、追加ダウンロード目標1GB/月以内（保証ではない）。最新の契約・使用量はFirebaseコンソールと公式料金ページ https://firebase.google.com/docs/database/usage/billing で確認。Blaze、有料サービス、Cloud Functions、新規プロジェクトを無断導入しない。
- https://anmilited.github.io/nyan-portal/cloud-sync-usage.html は現在のブラウザ・UIDのJSON通信量の参考値のみ。請求量や全ユーザー合計ではない。正式な使用量はFirebaseコンソールで管理。

## 7. 一括引き継ぎ・正式運用
- 旧端末からの移行が必要な作品は、個別の保存キー許可リストと変換・検証器を用意し、総合管理室に cloud-bulk-legacy.mjs 登録を依頼する。新作は原則として最初からUID別クラウド保存を設計するので旧データ移行は必要な場合だけ。
- 現在は6作品の一括引き継ぎをポータル内および一時専用ページで利用できる。同じオリジン・ブラウザの旧データを検出。本人確認後、空のクラウド枠だけ移行し、既存クラウドを上書きしない。元データを削除しない。競合は明示確認。UID・旧スナップショット別のSHA-256移行済み記録を両入口で共有し、再実行を安全にする。
- 未移行の旧データがある作品は、通常ポータルで引き継ぎを案内し起動を保留。新端末に旧データがなければ同じIDのクラウド保存を読み込む。ポータル内の正式起動リンクは現行6作品で cloud-sync-preview=1 を付ける。直接ブックマークの従来版は同期版とは限らない。新作の正式起動条件は公開時に登録。
- 一時専用ページ cloud-migration.html は2026-12-07 01:00 JST以降のアクセスをポータルへ転送する設計。ポータル内引き継ぎ機能は維持。初回移行を両入口で繰り返す必要はない。

## 8. 新作開発の標準ワークフロー
1. 本書と関連仕様・現行コードを読み、企画固有仕様と整合させる。
2. 開発初期に総合管理室へ連携申請：作品名、game ID、GitHub URL、公開URL、ゲームモード、ランキングmetricと範囲、観戦フレームと非公開項目、保存スロット/上限/頻度/復旧仕様、旧データ有無、無料枠見積。
3. 個別リポジトリで実装・テスト。未登録の共通機能は明示的な未連携状態で扱い、仮の本番書込や他作品IDの流用をしない。総合管理室がカタログ・SDK・スロット・DBルール・観戦・移行レジストリ等の必要箇所を整合更新する。
4. 認証/ゲスト/所有者切替、二重送信、通信断/再接続、競合/同時タブ、リロード/中断再開、旧データ移行、容量上限、ランキング・観戦、PC/スマホ実機、無料枠を検証。ボス戦等の長時間進行は終了/報酬/死亡の復旧を重点確認。
5. Node・Firebase Emulator（demoプロジェクトのみ）・実機のテスト結果を区別して報告する。既存テストは tests/cloud-save-core.test.mjs、tests/cloud-save-phase4b.test.mjs、tests/cloud-bulk-migration.test.mjs、tests/cloud-bulk-receipts.test.mjs と tests/cloud-save-rules.emulator.mjs。新作分を追加。未実施は未実施と明記。
6. 総合管理室が既存機能への影響と本番ルールとの差分を確認。承認後に必要なルールを管理者が公開し、SDK・ゲーム・ポータルの順序を調整して有効化。既存データを消さない。公開後の障害報告、復旧、ロールバック手段を確保する。

## 8.1 GitHub連携・自己復旧規則（全開発室必須）
新作・既存作品の実装、アップデート、バグ修正、素材追加に適用する。GitHubへの反映が依頼されている場合、ローカル制作の終了だけでは制作完了としない。
- 実装完了後は必ずGitHubへ反映すること。依頼された対象リポジトリ・ブランチ・変更範囲を守り、既存の承認・公開手順は維持する。
- GitHubへの接続・書き込みができないと判断した場合は、GitHub連携ツールを再確認し、初回失敗後に最大3回までリトライすること。利用可能なツールを再探索し、実際の読み取り・書き込み結果で判断する。
- ローカル実行環境からの直接pushが不可能でも、GitHub連携機能による反映を試みること。ローカルのgit CLI・ネットワーク・認証の失敗を、GitHub連携機能全体の利用不能と混同しない。
- 画像生成、ファイル生成、コード実行後も、GitHub連携の利用可否を改めて確認すること。
- 書き込み結果が不明な場合は、再書き込み前に対象ブランチ・ファイル・コミットを読み直し、二重コミットや上書きを防ぐ。権限不足・競合等を迂回するための強制pushや無断の公開・権限変更は禁止。
- コミットSHAを確認し、対象ブランチへの反映成功をもって制作完了とすること。PRの作成・マージ・Pages配信は別の状態として扱い、公開まで依頼されている場合はその結果も確認する。
- リトライ後も失敗した場合に限り、実際に発生したエラーと試行内容（利用した連携手段、対象、回数、反映済み/未反映の範囲）を報告すること。利用不能・未反映の状態で成功を宣言しない。トークン・認証情報は報告に含めない。
- 連携ツールが利用できないことが実際に確認できた場合も、その時点で確認できた事実と未完了の作業を明記する。原因を未検証のまま断定しない。

## 9. 現行リリース状態（2026-12-04）
- 6作品とポータルはmainに反映、クラウド同期の正式ポータル起動と一括移行を導入。ユーザーによるFirebase本番ルール公開と本人端末での引き継ぎ成功の報告あり。Node回帰・Firebase Emulatorの公開前検証は成功。
- 全ギルメンの端末・最大容量セーブ・実通信量・競合復旧の網羅的な実証は完了していない。実運用で継続確認する。新作は既存作品の成功を理由に自身のテストを省略しない。
- 本書の更新自体は仕様書のみ。既存ゲームコードやFirebase本番ルールを変更しない。

## 付録 A: 現行ランキング指標・集計規格
以下は更新直前のGitHub版GAME_INTEGRATION.mdから引き継いだ登録済み指標。追加時は現行SDK/DBルールと照合して更新する。
## 指標
| game | metric | 内容 | 集計 |
|---|---|---|---|
| pazu | endless_score | エンドレスの終了得点 | 最大 |
| pazu | timed_score | タイムアタック終了得点 | 最大 |
| pazu | cpu_wins | CPU対戦の勝利 | 合計 |
| pazu | online_wins | オンライン対戦の勝利 | 合計 |
| jara | wins | 正常終了した対局で1位の本人（同点1位含む） | 合計 |
| jara | high_score | 対局終了時の本人の持ち点 | 最大 |
| jara | matches | 正常終了した対局の参加数（複数局構成なら設定された1対局の終了ごと） | 合計 |
| cross | clears | 正常クリアした問題 | 合計 |
| cross | level | クリアした時点の問題レベル 1〜10 | 最大 |
| cross | time_5 / time_10 / time_15 | 盤面サイズ別クリア秒数、1以上の整数（ヒント使用時は最速記録に送らない） | 最小 |
| hunt | clears | 累計捕獲数（全ステージ）（1〜1匹） | 合計 |
| hunt | high_score | ひだまり公園 最高得点（1000〜6400点） | 最大 |
| hunt | park_time | ひだまり公園 最速捕獲（1〜86400秒） | 最小 |
| hunt | park_moves | ひだまり公園 最少手数（10〜25手） | 最小 |
| hunt | cave_score | きらきら洞窟 最高得点（1000〜6400点） | 最大 |
| hunt | cave_time | きらきら洞窟 最速捕獲（1〜86400秒） | 最小 |
| hunt | cave_moves | きらきら洞窟 最少手数（26〜64手） | 最小 |
| hunt | forest_score | 迷いの森 最高得点（1000〜6400点） | 最大 |
| hunt | forest_time | 迷いの森 最速捕獲（1〜86400秒） | 最小 |
| hunt | forest_moves | 迷いの森 最少手数（40〜100手） | 最小 |
| hunt | town_score | 真夜中の街 最高得点（1000〜6400点） | 最大 |
| hunt | town_time | 真夜中の街 最速捕獲（1〜86400秒） | 最小 |
| hunt | town_moves | 真夜中の街 最少手数（90〜225手） | 最小 |
| hunt | demon_score | 魔王モード 最高得点（1000〜6400点） | 最大 |
| hunt | demon_time | 魔王モード 最速討伐（1〜86400秒） | 最小 |
| hunt | demon_moves | 魔王モード 最少手数（90〜225手） | 最小 |
| hunt | demon_clears | 魔王モード 討伐回数（1〜1回） | 合計 |
| cube | time_1 | はじめての組み木 最速クリア（1〜2592000秒） | 最小 |
| cube | moves_1 | はじめての組み木 最少手数（1〜100000手） | 最小 |
| cube | time_2 | ねじねじ組み木 最速クリア（1〜2592000秒） | 最小 |
| cube | moves_2 | ねじねじ組み木 最少手数（1〜100000手） | 最小 |
| cube | time_3 | いろいろ組み木 最速クリア（1〜2592000秒） | 最小 |
| cube | moves_3 | いろいろ組み木 最少手数（1〜100000手） | 最小 |
| cube | time_4 | ひみつの組み木 最速クリア（1〜2592000秒） | 最小 |
| cube | moves_4 | ひみつの組み木 最少手数（1〜100000手） | 最小 |
| cube | time_5 | さいごの組み木 最速クリア（1〜2592000秒） | 最小 |
| cube | moves_5 | さいごの組み木 最少手数（1〜100000手） | 最小 |
| cube | practice_clears | 実践モード累計クリア（1〜1回） | 合計 |
| cube | practice_level | 最高クリアLv（1〜10Lv） | 最大 |
| cube | practice_clears_1 | Lv.1 クリア回数（1〜1回） | 合計 |
| cube | practice_clears_2 | Lv.2 クリア回数（1〜1回） | 合計 |
| cube | practice_clears_3 | Lv.3 クリア回数（1〜1回） | 合計 |
| cube | practice_clears_4 | Lv.4 クリア回数（1〜1回） | 合計 |
| cube | practice_clears_5 | Lv.5 クリア回数（1〜1回） | 合計 |
| cube | practice_clears_6 | Lv.6 クリア回数（1〜1回） | 合計 |
| cube | practice_clears_7 | Lv.7 クリア回数（1〜1回） | 合計 |
| cube | practice_clears_8 | Lv.8 クリア回数（1〜1回） | 合計 |
| cube | practice_clears_9 | Lv.9 クリア回数（1〜1回） | 合計 |
| cube | practice_clears_10 | Lv.10 クリア回数（1〜1回） | 合計 |
| cube | maou_clears | 魔王モード 完全クリア回数（1〜1回） | 合計 |
| cube | maou_floor | 魔王モード 最高到達階層（1〜5階） | 最大 |
| cube | maou_progress | 魔王モード 最大解体率（0〜100%） | 最大 |
| dungeon | reach | 最高到達難易度・階層（101〜103、201〜205、301〜310、401〜430の整数のみ） | 最大 |
にゃんジョン！！は新規冒険B1到達・階移動・再開時の未送信最高到達で reach を送信。101=びぎにゃー B1F、205=ふつう B5F、310=むずかしい B10F、430=魔王 B30F。解放や最終討伐での加点なし。結果IDは runId-reach-value、同一UIDで再送し最大値を保持。隙間の値はSDK・集計・DBルールで拒否。観戦は探索・ボス戦に対応。
にゃんキューブ！は正常クリアのみ、ページ可視中の経過秒（切り上げ、最低1秒）と成功した1マス移動・ネジ解除・色変更・ピクロスのマスタップ（爆弾含む）の合計を、同一結果IDで送る。Ver.0.2.0 は固定チュートリアル5面と実践モード（10×10×10、Lv.1〜10、C1シード生成）。固定面は time_1〜5 / moves_1〜5 を維持・追加。実践は問題間のタイム・手数の公平性がないため、正常クリアごとに同一resultIdで practice_clears=1、practice_level=クリアLv、practice_clears_<Lv>=1 の3指標を送信する。同一シードの別クリアは別resultId。途中退出・リスタート・ゲストは対象外。未送信結果は端末保留・再送。Ver.0.4.0 魔王モードは実践Lv.10クリア後に解放、M1シード・地下5階層・独立セーブ。完全クリア時のみ maou_clears=1 を挑戦の結果IDで送信。階層突破・失敗・完全クリア時は maou_floor（1〜5）と maou_progress（解体済みピース割合の整数% 0〜100）を、挑戦IDと指標・値から生成した安定した結果IDで送信する。再送時も同一IDを使用。魔王モードのみ進捗観戦対応。
にゃんハント！の公園最高得点は互換性維持のため high_score（park_score ではない）。clears は通常4ステージ合計。魔王は討伐成功時のみ demon_clears=1 と demon_score / demon_moves / demon_time を同一結果IDで送信（爆発失敗は送信せず通常clearsに加算しない）。正常捕獲のみ、同じ結果IDで各指標を送信し、86400秒を超える場合はタイムのみ送信しない。観戦は未対応。
タイムは問題の難易度が混在するサイズ別の参考値。レベル別・難易度別・シーズン追加はポータル側のカタログとルールを同時更新する。
## ポータル側
- 登録済みプレイヤー向けランキング。期間: 歴代 / 今週(月曜〜) / 今月、日本時間。サーバー受信時刻で集計するため、遅延送信は受信時の期間に算入。
- 保存先 rankingEvents/{game}/{metric}/{uid}/{resultId}。フィールド value, nickname, at。nickname は送信時点の名前で、表示は該当指標の最新記録の名前。4桁IDは含めない。
- 記録は変更不可・同一キーの再送は重複として扱う。Firebaseルールで本人・指標・値の範囲を検証。ブラウザで計算した得点の真偽までは保証できないので、身内用βとして扱う。外部公開・大規模化時はサーバー検証・レート制限・集計キャッシュが必要。
- ポータルの database.rules.json をFirebaseコンソールに公開するまでランキングは動作しない。登録・管理者の旧ルールは維持している。

## 10. 新規開発室への標準指示
「HYPER NEET GAMES共通規格 https://github.com/anmilited/nyan-portal/blob/main/GAME_INTEGRATION.md の最新版と参照先をGitHubから読み込み、今回のMASTER_SPEC.mdと整合させて開発してください。共通ID、ランキング、観戦、クラウドセーブ、無料枠対策を初期設計に組み込み、総合管理室への登録依頼とテスト結果を報告してください。GitHub連携・自己復旧規則（8.1）を守り、コミットSHAと反映結果を確認してください。未承認の本番ルール変更・他作品改変は行わないでください。」

## 11. 共通ポータル戻るボタン（NYAN PORTAL RETURN v1）
- 全作品（新作を含む）のタイトル／扉画面またはタイトルを兼ねる共通ヘッダーに、下記共通デザインの「ポータルへ戻る」リンクを設置する。ゲスト・登録済みの双方から利用可能。
- 遷移先は https://anmilited.github.io/nyan-portal/ 固定、同一タブ（target="_self"）。ブラウザ履歴や認証状態、外部SDKに依存しない。既存の登録・ログインリンクや観戦専用ナビゲーションは必要に応じて維持する。
- タイトル画面に限定できる作品はプレイ中に表示しない。タイトルとプレイが共通のヘッダーの場合は既存の戻る導線を置き換え、操作やセーブ・同期・退出処理を変更しない。スマホで折り返しを許容し、盤面や操作ボタンを遮らない。
- 肉球SVG・配色・文言・44px以上のタップ領域・フォーカス表示を共通化する。追加画像、外部スタイルシートや通信を必要としない。各作品の index.html に以下を組み込む。

```html
<style id="nyan-portal-return-style">/* NYAN PORTAL RETURN v1 */
a.nyan-portal-return{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;max-width:100%;padding:8px 12px;margin:0;border:1px solid #d8ae94;border-radius:999px;background:#fff5e7;color:#8b5140;text-decoration:none;font:700 13px/1.35 system-ui,sans-serif;letter-spacing:0;white-space:nowrap;box-shadow:0 2px 0 #e3c5b2;vertical-align:middle;flex:0 0 auto;cursor:pointer;touch-action:manipulation}
a.nyan-portal-return svg{display:block;width:20px;height:20px;flex:0 0 20px;pointer-events:none}
a.nyan-portal-return span{color:inherit;font:inherit;letter-spacing:inherit}
a.nyan-portal-return:visited{color:#8b5140}
a.nyan-portal-return:hover{background:#ffe8d8;color:#8b5140}
a.nyan-portal-return:active{box-shadow:none;transform:translateY(2px)}
a.nyan-portal-return:focus-visible{outline:3px solid #a96950;outline-offset:3px}
.nyan-portal-return-row{display:flex;justify-content:center;margin:10px 0}
</style>
<div class="nyan-portal-return-row"><a class="nyan-portal-return" href="https://anmilited.github.io/nyan-portal/" target="_self" aria-label="にゃんげーむ！ポータルへ戻る"><svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true" focusable="false"><g fill="currentColor"><ellipse cx="6" cy="12" rx="3.4" ry="4.5" transform="rotate(-26 6 12)"/><ellipse cx="12" cy="7" rx="3.4" ry="4.5" transform="rotate(-8 12 7)"/><ellipse cx="20" cy="7" rx="3.4" ry="4.5" transform="rotate(8 20 7)"/><ellipse cx="26" cy="12" rx="3.4" ry="4.5" transform="rotate(26 26 12)"/><path d="M16 12c-4 0-5 4-9 8-5 6 1 11 6 8 2-1 4-1 6 0 5 3 11-2 6-8-4-4-5-8-9-8z"/></g></svg><span>ポータルへ戻る</span></a></div>
```

ヘッダーに配置する場合は行ラッパーを省略可。既存のタイトル構造を維持し、上書きCSSとの競合とスマホ表示を確認する。Firebaseルール変更は不要。

## 12. NYAN CLOUD RESCUE Phase 1
- [にゃんデータ救急室](https://anmilited.github.io/nyan-portal/cloud-rescue.html) は現在の認証UIDの許可済み29スロットのみを読み取り診断。ローカルエンベロープとIndexedDBジャーナルを読み取り、保存状態・サイズ・確定/未確定revision・最終通信試行を表示。保存日時自体は現行スキーマにないため推測しない。
- 遠隔は明示操作で選択した1スロットのmetaだけをGET。本体の取得、書き込み、hydrate、flush、復元、削除、定期通信を行わない。診断はメタ情報と形式の照合で、ゲーム固有の整合性保証ではない。ゲームを閉じて利用し、UID変更時は診断を破棄。
- 共有用レポートにはUID、4桁ID、ニックネーム、operationId、token、payload、保存本体、任意のエラー原文を含めない。固定状態コードだけを出力する。重大障害では端末データを削除・リセットせず既存バックアップを確保し、総合管理室で調査する。
- Phase 2（世代別端末バックアップ）は§13。Phase 3（競合復旧）は別途段階開発。ゲーム固有の検証、終了状態・報酬重複防止を先に設計する。Firebase無料枠・既存データを維持。

## 13. NYAN CLOUD RESCUE Phase 2 — 世代別バックアップ
- 共通SDKの既存の正常確定処理（hydrate、flush、ACK再照合、明示remote採用）で、前後の確認済みbaseを同一UID・game・slotのIndexedDB履歴キーに最大3世代保持。最新revisionを必ず保持し、10分帯・1時間帯の異なる旧世代を優先、空きは新しい履歴で補う。capture時刻は端末での取得時刻でありサーバー保存時刻ではない。新しいタイマー、追加GET/PUT、Firebaseルール変更なし。
- 既存ジャーナルと保存プロトコルを維持。履歴は別キー、ベストエフォート。失敗しても本体の確定を妨げない。履歴異常のフラグは可能な範囲で端末に残す。容量上限は各スロットの既存payload上限×3（別途メタ/DBオーバーヘッド）。履歴はUIDごと、端末内のみでありブラウザデータ消去やストレージ退避で失われ得る。
- 保存確定済みのJSON・バイト上限・メタ形式を検査し、履歴の重複revisionを排除。終了・破棄（tombstone）も履歴として保持する。ゲーム固有の正当性や未同期の進捗を保証しない。救急室の診断後、選択スロットの履歴一覧とチェックサム検証付きローカル書き出しを提供。診断レポートは履歴件数/状態のみで秘密を含めない。書き出しには内部UID・payloadが含まれるため外部共有禁止。
- Phase 2では復元、クラウド書き戻し、死亡・クリアの巻き戻しを禁止。Phase 3でゲームごとのランID・終端・報酬・整合性を検証してから別途実装。既存の移行用バックアップと別形式。新SDKを読み込んだ後の確定処理から履歴が蓄積し、過去の消失revisionは復元しない。
