# にゃんシリーズ 共通プレイヤー・ランキング連携規格 v0.3
対象：にゃんぱず、にゃんじゃら、にゃんクロス、にゃんハント！、今後の新作。ポータル管理室が管理する共通API。
## 絶対条件
- 既存の Firebase 対戦用プロジェクト、対戦ルール、既存ゲームのローカルセーブは維持。
- プレイヤーはポータルで登録済みのニックネームと4桁IDを使う。ゲーム側で別のIDを発行しない。4桁IDは認証用の秘密なのでURL、戦績、画面のランキング、ログに含めない。
- GitHub Pages の同一オリジン https://anmilited.github.io/ で、Firebaseアプリ名 nyan-portal-player と認証永続化を共有する。管理者アプリを使用しない。
- ゲストは従来通り遊べるがランキングに記録しない。共通認証が失敗してもゲーム本体は止めない。
- 既存プレイヤーの内部UID・登録データを変更/削除しない。
## API (ES Modules)
```js
const portal = await import('https://anmilited.github.io/nyan-portal/portal-sdk.js');
const player = await portal.getPortalPlayer(); // {uid, nickname} または null
// ゲーム・対局の開始時に player.uid と結果IDを固定・保存
const resultId = portal.newResultId();
// 正常終了時。例: にゃんぱず エンドレス
if (player) {
  const r = await portal.submitResult({
    game: 'pazu', metric: 'endless_score',
    value: finalScore, resultId, playerUid: player.uid
  });
  // status: saved / duplicate / guest_or_changed
}
```
- SDK取得・プロフィール取得・送信は try/catch で囲み、エラー時にプレイや既存結果画面を壊さない。ゲストに登録リンク https://anmilited.github.io/nyan-portal/ を表示。ポータルから戻った際は再取得。登録済みならゲーム内のニックネームに自動反映するが既存の対戦ルーム仕様は壊さない。
- resultId は対局/プレイ/問題ごとに一意。再送時は同じ値を使用。保存データ、リロード復帰、オンラインの複数クライアントによる二重計上に注意。オンライン対局は既存の安定した room/match/round ID として8〜100文字の英数字・ハイフン・アンダースコアに正規化（衝突しないようにする）。各本人が自分の結果だけを送信する。
- 同じ結果IDを異なる metric に送るのはOK。1つの metric に同じ結果IDを2回送っても二重計上されない。リトライが必要なら同一UIDと結果IDを維持して再送する。アカウントがプレイ中に変われば送信しない。
- 送信値は整数。勝利/クリア/対局数は1回につき value:1。敗北を勝利として送信しない。キャンセル・途中退出・観戦は対象外。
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
にゃんハント！の公園最高得点は互換性維持のため high_score（park_score ではない）。clears は全4ステージ合計。正常捕獲のみ、同じ結果IDで各指標を送信し、86400秒を超える場合はタイムのみ送信しない。観戦は未対応。
タイムは問題の難易度が混在するサイズ別の参考値。レベル別・難易度別・シーズン追加はポータル側のカタログとルールを同時更新する。
## ポータル側
- 登録済みプレイヤー向けランキング。期間: 歴代 / 今週(月曜〜) / 今月、日本時間。サーバー受信時刻で集計するため、遅延送信は受信時の期間に算入。
- 保存先 rankingEvents/{game}/{metric}/{uid}/{resultId}。フィールド value, nickname, at。nickname は送信時点の名前で、表示は該当指標の最新記録の名前。4桁IDは含めない。
- 記録は変更不可・同一キーの再送は重複として扱う。Firebaseルールで本人・指標・値の範囲を検証。ブラウザで計算した得点の真偽までは保証できないので、身内用βとして扱う。外部公開・大規模化時はサーバー検証・レート制限・集計キャッシュが必要。
- ポータルの database.rules.json をFirebaseコンソールに公開するまでランキングは動作しない。登録・管理者の旧ルールは維持している。
## 開発室への依頼
この仕様を読み、自ゲームの実際のコードと終了/結果判定・既存セーブ仕様を確認してから必要な箇所に共通SDKを組み込む。既存データの一括登録は行わず、連携後の新しい記録から開始する。ゲスト・登録済み・途中退出・二重送信・同じIDの再ログインをテスト。ポータル側のFirebaseプロジェクト、ルール、ID管理は変更しない。実装結果とテスト結果を報告する。
