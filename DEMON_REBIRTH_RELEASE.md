# にゃんポータル：魔王再誕 正式公開候補

2026-12-31 JST / HNN CEO承認 Phase 6

- 基点（正式Portal main、GALAXY公開済み）: `f47246835072377cc8683e5623a0b87d33b12c16`。独立候補ブランチ: `release/demon-rebirth-official`。
- Cubeカードの既存7作品、旧魔王、通常プレイ・クラウド判定、GALAXY導線に加え、`https://anmilited.github.io/nyan-cube/demon-rebirth/` の「魔王再誕であそぶ」副導線（全16区域27,066材）を追加。独立の端末内保存で、古い試遊セーブ・既存モードのセーブは移行しない。通常Cubeのクラウドゲートと異なり、この副導線にcloud-sync-previewやプレイヤーIDを付加しない。
- portal-sdk.js / player.js / ランキング・観戦・クラウド・データ引き継ぎ・Firebase本番設定・既存ゲームURLは不変。新しい共通ゲームID・ランキングmetric・スロットを追加しない。JavaScriptを使えない場合の既存一覧にも同じ副導線を追加。カードは通常のにゃんキューブ内、全作品数・並びは不変。
- 検証：`node --test tests/demon-rebirth-portal.test.mjs`（実indexのインラインカタログスクリプトを仮想DOMで検証）4/4。7既存ゲームID/URL、7作品の数と表示順、ゲスト/ロード中/認証済・正常/移行保留/ブロック/エラーの各起動ゲート、イベントのリンク書換・クリック遮断の限定、全/ソロ/マルチフィルタ、noscript URL 9本を確認。開発中の試遊Vercel URLを配布しない。
- 既存6スイート21/21。固定基点の元コード・各テストを Node V24.24.0 の読み取り専用VM内で実行（読み取り検査のJSONルール部分はGitHub固定原典の該当サブツリーを注入、Firebaseネットワーク不要）。新規4/4も実カタログを固定原典から読み実行。実ブラウザー・Firebase Emulator・本番/実UIDは未検証。今回の候補は公開前のローカル確認のみ、正式Cubeの配信と実リンク確認は統括ゲート。
- 統合順：正式Cubeの固定コミット・独立QA・Pages本番 /demon-rebirth/ のHTTPおよび動作を確認してから、Portalの正本main変化を照合しこの候補をレビュー、mainへ反映。Portal配信後にCubeカードの旧通常リンク・GALAXYリンク・新リンクと他作品導線を本番で確認する。公開を先行しない。
- ロールバック：Portal mainに統合する前に基点SHAを固定、反映後も統合SHAを記録。新導線に重大事故なら、新規3ファイルの差分だけを戻すリバート候補（index.htmlを基点の同じblobへ復元し、追加2ファイルのみ取り除く）を作成し、テスト後に反映。並行変更があればGitのrevert/差分照合で保存する。reset/force push、旧セーブ削除、Firebase設定変更は禁止。ゲーム側のロールバックは別担当の手順。Portalの新導線取り下げで旧全作品には影響を与えない。
