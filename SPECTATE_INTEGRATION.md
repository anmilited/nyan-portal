# にゃんシリーズ 共通観戦連携規格 v0.4

## 目的・必須条件
ポータルの「にゃんこ観戦広場」に公開中のプレイを自動掲載し、観戦ボタンから各ゲームの読み取り専用観戦画面に移動する。動画ではなく公開用の描画データを同期する。既存の対戦Firebase、セーブ、ランキング、ゲームのルールを変更しない。ポータル登録済みプレイヤーのみ公開・観戦できる。ゲストは従来通りプレイ可能。公開は明示的な許可（初期OFF）、途中で停止できる。観戦者はプレイヤーの席を占有せず、ゲーム操作・対戦処理・得点送信をしない。4桁ID・認証情報は送らない。
 
## 共通SDK
同一オリジン GitHub Pages 上で、既存の共通認証を再利用する。動的 import で読み込み、通信エラーや未登録時もゲーム本体は止めない。以下は組み込み例。ゲーム固有の実際の状態・終了条件は各開発室で確認する。

```js
const live = await import('https://anmilited.github.io/nyan-portal/spectate-sdk.js');
const portal = await import('https://anmilited.github.io/nyan-portal/portal-sdk.js');
const p = await portal.getPortalPlayer();
// プレイ開始時のUIDを固定。公開許可ONのときだけ実行。
const broadcast = p ? await live.startBroadcast({
  game: 'pazu', // jara / pazu / cross / cube / dungeon
  mode: 'エンドレス',
  detail: 'Lv.1',
  playerUid: p.uid,
  state: makePublicFrame() // ゲーム側で実装する公開用JSONオブジェクト
}) : null;
// プレイ中、公開用の状態が変わった時のみ
broadcast?.update(makePublicFrame(), 'Lv.2');
// 正常終了・退出・公開OFF・対局変更時
await broadcast?.stop();
```

- 開始・更新・停止を try/catch で囲む。開始が非同期なのでプレイが終了してから開始が完了した場合も必ず stop する。画面遷移と競合しないよう世代番号等で管理する。
- 1公開につき1発行者。オンライン戦はホスト1名だけが双方の公開可能な盤面を送信する。参加者全員に公開可否を確認し、全員の同意が揃ったときのみ公開。1名でも拒否・同意撤回なら停止。CPU戦・ソロは本人の同意で可。ホスト交代は旧公開を終了し新しい公開を開始する。
- SDKは変更フレームをまとめて最大約1秒に1回送信し、20秒ごとにメタデータを更新する。フレームはJSONオブジェクト、最大16,000文字。ディレクトリと盤面を分離し、ポータルは盤面を読まない。通信断の自動削除と90秒の有効期限フィルタがある。バックグラウンドで長く停止すれば一覧から消える場合がある。
- detail は公開可能な短い進行情報（最大100文字）、mode は40文字以内。detail はハートビートで反映される。ニックネームは開始時に取得する。
 
## 観戦リンクと観戦画面
ポータルが各ゲームのルートURLに `?watch=<session>&host=<uid>` を付ける。UIDはFirebase内部UIDで4桁IDではない。リンクの解析はゲーム起動時に行い、通常のプレイヤー参加・招待処理より先に観戦画面へ分岐する。

```js
const link = live.parseWatchLink();
if (link) {
  const viewer = await live.watchBroadcast({
    game: 'pazu',
    ...link,
    onFrame: (state, serverTime) => renderReadOnly(state),
    onStatus: status => showSpectatorStatus(status)
  });
  // 観戦終了・画面切替時
  // await viewer?.stop();
}
```

状態: login_required / live / ended / reconnecting / unavailable / invalid_frame。未登録ならポータル登録リンクを案内する。終了・接続断・権限エラー時は状態を表示する。初回フレーム前は読み込み中。ホストが配信を停止したら盤面を更新せず終了表示。観戦画面にはポータルへの戻るリンクをつける。観戦のために対戦ルームに入らない。フレームは信頼せずスキーマ・サイズ・型を検証し、文字列は textContent 等で表示する（innerHTML に埋め込まない）。描画専用モデルを使い、ゲームエンジンへの操作や保存・ランキング処理を起動しない。観戦者の接続はタブ単位、ポータルで同じUIDを1人と数え、配信者は除外する。

## ゲーム別の公開フレーム設計
| game | 対応対象 | 公開してよい内容 | 絶対に送らない情報 |
|---|---|---|---|
| jara | オンライン・CPU補充 | 公開された捨て牌・鳴き牌・持ち点・局数・公開済みプレイヤー名・現在の手番 | 未公開手牌、山牌、次に引く牌、秘密の乱数、対戦用認証情報 |
| pazu | エンドレス・タイムアタック・CPU・オンライン | 現在表示されている盤面、公開スコア、残り時間、公開済み攻撃演出情報 | 非公開の次の生成情報、乱数状態、対戦用認証情報 |
| cross | 通常・カラー・魔王等のソロモード | プレイヤーが塗った現在盤面、公開ヒント、盤面サイズ、経過時間、モード | 正解画像、解答配列、生成シードなど解答を逆算できる内部情報 |
| cube | 魔王モードのみ・進捗観戦 | version:1, mode:'maou', floor, total, removed, seconds, status（playing / failed / clear） | シード、爆弾、解答、内部座標、ピース配置、その他内部状態 |
| dungeon | 探索・ボス戦 | version:1, kind:explore/boss、難易度・階層・HP、発見済み地図/イベント・現在座標/方向・遭遇、ボス種別・HP・状態・表示範囲ノーツ・公開判定 | 秘密ID、乱数、未発見の地図/秘密、全階層、謎解き解答、所持品、内部状態 |
- フレームの具体的スキーマは各ゲームで定義し、versionを付ける。描画に必要な公開データだけを手作業で抽出する。内部状態を丸ごと JSON.stringify してはいけない。観戦者が開発者ツールでフレームの全データを見られる前提で設計する。観戦者が口頭で助言すること自体は防げない。

にゃんキューブ！の観戦リンクは既存のルートURL形式を維持し、ゲーム側が `maou-watch.html` にクエリを保持して分岐する。公開初期OFF。3D盤面の再現は行わず、階層・解体済みピース数・割合・経過時間・状態のみ表示する。SDKはcubeのフレームを上記7フィールドに限定して送信する。

にゃんジョン！！は `watch.html` へルートURLから分岐する。公開初期OFF、modeはびぎにゃー/ふつう/むずかしい/魔王、detailはB階数またはボス戦。公開フレームの詳細はゲーム側 phase5-portal.js を参照。SDKは探索・ボス戦で許可フィールドのみ再抽出し、既存の16,000文字上限を適用する。探索は公開2D地図、ボス戦は簡易描画であり完全3D再現ではない。

## データベース
- liveSessions/{ownerUid}/{sessionId}: game, mode, detail, nickname, startedAt, updatedAt
- liveFrames/{ownerUid}/{sessionId}: payload（JSON文字列）, updatedAt
- liveViewers/{ownerUid}/{sessionId}/{viewerUid}/{tabId}: server timestamp
- 既存 players / admins / rankingEvents を維持。DBルールはポータル管理室のみ変更する。公開者だけが自身のメタ・フレームを書ける。観戦者は自身の存在情報だけ書ける。観戦フレームの読み取りは有効な公開があるときのみ。登録済みユーザー向けの身内用βであり、4桁認証やクライアントの申告を強固なアクセス制御とみなさない。
- 終了時にメタ・フレームを削除。通信断時に自動削除、一覧では古いレコードを除外する。異常終了で残ったレコードは管理者が必要に応じて掃除する。無料枠は保証しない。小規模運用から通信量を確認する。
- ポータルの最新 database.rules.json をFirebaseコンソールに公開するまでは観戦機能は動作しない。

## 開発室への依頼・テスト
このMDと既存の GAME_INTEGRATION.md を読み、ゲームに公開ON/OFF、公開フレーム抽出、観戦専用UI、終了時停止を実装する。通常のゲーム・ランキング機能を維持する。別ブラウザの登録済みプレイヤーで、公開ON→ポータル掲載→観戦→操作同期→観戦者数→観戦退出→公開停止の順にテストする。公開OFF時は送信されないこと、ゲスト・通信断・同一ユーザーの複数タブ・観戦による戦績二重送信がないこと、公開フレームに非公開情報が入っていないことを確認。実装結果と実機テスト結果を報告する。ポータル側のファイルとFirebaseルールは変更しない。
