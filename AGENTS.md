# TAKO-SEN — Agent向け開発ガイド

TAKO-SEN（`tako-sen`）は、Star Battle系のパズルをベースにした、スマートフォン向けのロジックパズルゲームです。

ゲームのテーマにはデフォルメされたタコを使用します。

名称の「TAKO-SEN」は、タコ（TAKO）と、このゲームのルーツであるStar Battleへの敬意を込めた「戦（SEN）」を組み合わせたものです。

## 設計仕様の参照

ゲームの仕様・設計判断については、実装前に必ず [`docs/DESIGN.md`](docs/DESIGN.md) を確認してください。

特に以下に関係する変更では、`docs/DESIGN.md` を正とします。

- ゲームルール
- 問題生成
- Solver
- Logical Solver
- ヒント
- プレイヤー操作
- ショートカット
- 難易度
- 盤面の視覚表現
- ゲーム進行
- データ保存

詳細なゲーム仕様やUX仕様をこのファイルへ重複して記載しないでください。

実装上の都合と `docs/DESIGN.md` が衝突する場合は、`docs/DESIGN.md` を優先します。

要求された機能が `docs/DESIGN.md` の「設計原則」に反する可能性がある場合は、勝手に実装方針を変更せず、その矛盾を指摘してください。

## 技術構成

基本技術として以下を使用します。

- TypeScript
- Vue 3
- Vite
- Cloudflare Workers + Static Assets
- Vitest

特別な理由がない限り、この構成から外れないでください。

ゲームはバックエンドへの接続なしでもプレイ可能なクライアントアプリケーションとして成立させます。

Cloudflare固有の処理をパズルのコアロジックへ持ち込まないでください。

小規模かつ十分にテスト可能な実装で済む場合は、安易に外部依存を追加しないでください。

## ローカルでの開発サーバー

kan-game.app の ID 基盤（kan/game の `cf dev`）と、画面と API（`vite`）は `scripts/dev.mjs` が一括で起動します。API の Worker は `@cloudflare/vite-plugin` で画面と同じ `vite` から配るので、`/api` の転送はありません。起動には次の 2 つの npm script を使います。

| コマンド           | 用途                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| `npm run dev:roji` | [roji](https://github.com/kan/roji) を通して起動する。`https://tako-sen.<roji のドメイン>` で開ける |
| `npm run dev:all`  | roji なしで起動する。画面は `http://localhost:5173`                                                 |

- roji が使える環境では、ローカルの開発サーバーを `npm run dev:roji` で起動してください。**その環境では、`npm run dev:all`、`npm run dev`、`vite` や `wrangler dev` の直接の実行で起動しないでください。**
  - 理由: ポートを固定すると、他のプロジェクトの開発サーバーと衝突します。`roji run` は空いているポートを選び、決まった URL を付けます。
  - roji が使えるかは、`command -v roji` が成功し、`roji health` が「正常」を返すことで確かめます。2026-10-13 に 1.5.0 で動作を確認しました（`roji version`）。
  - 開く URL は、起動時に出る `roji: https://... -> localhost:<ポート>` の行か `roji routes` で確かめてください。roji のドメインは環境ごとに違うので、URL を決め打ちしないでください。
- roji が入っていない、または動いていない環境では、`npm run dev:all` を使ってください。画面のポートは 5173 に固定で、使用中なら起動に失敗します。別のポートへ移すと、`scripts/dev.mjs` が渡した `ALLOWED_ORIGINS` にない origin になり、API が `403` を返すためです。
- ID 基盤のポートと、2 つの Worker の devtools のポートは、起動のたびに空いているものを選びます（画面と API のポートは上のとおり、roji のときだけ変わります）。ID 基盤のポータルの URL は環境変数 `VITE_KAN_GAME_PORTAL` で、API の devtools のポートは `TAKO_INSPECTOR_PORT` で `vite` へ渡します。ポートを決め打ちしないでください。
- `scripts/dev.mjs` は API の Worker へ渡す vars（`ALLOWED_ORIGINS`、`ID_PUBLIC_KEYS` など）を環境変数 `TAKO_DEV_VARS` に JSON で入れ、`vite.config.ts` が `cloudflare({ config })` で `vars` を上書きします（`wrangler dev --var` の代わり）。`ALLOWED_ORIGINS` は画面の origin（roji を通すときは roji の URL の origin も）で、ID 基盤へも同じものを渡します。`.dev.vars` に roji の URL を書き足さないでください。
  - **`.dev.vars`（無ければ `.env`、`.env.local`、プロセスの環境変数）に同じ名前の値があると、`vite` はそちらを使います**（`--var` と逆です）。`scripts/dev.mjs` は、自分が渡す名前がこれらのファイルにあると、値が同じでも案内を出して止まります。ファイルから消してください。同じ名前の環境変数は `vite` へ渡しません。`DAILY_SEED_SECRET` だけはファイルの値を優先し、そこに無ければローカル用の値を渡します
  - Web Push の鍵（`VAPID_PRIVATE_KEY`、必要なら `VAPID_PUBLIC_KEY`）は、環境変数か、無ければ `.dev.vars` などのファイルから `scripts/dev.mjs` が読んで渡します。`wrangler.jsonc` が `secrets` を宣言しているので、渡さなければ `vite` はファイルの `VAPID_PRIVATE_KEY` を読みません。ファイルから読んだ名前は衝突として扱いません。環境変数とファイルの両方にあると止まります（渡した名前は `vite` もファイルから読み、ファイルの値が勝つため）
  - 起動時に出る `Missing required secrets: ALLOWED_ORIGINS, DAILY_SEED_SECRET` の警告は無害です。vite-plugin が `cloudflare({ config })` の上書きより前に `secrets.required` を調べるためで、値は Worker へ届いています
- **dev registry の場所をそろえます。** kan/game の `cf dev`（内部で `wrangler dev` が動く）と `@cloudflare/vite-plugin` は既定の場所が違い、そのままでは API の `ID` が `Worker "kan-game-local" not found` になります。`scripts/dev.mjs` は `CLOUDFLARE_DEV_REGISTRY_PATH` を `~/.config/.wrangler/registry` にして、2 つのプロセスへ渡します（kan/game の docs/GAME_GUIDE.md「ローカルの開発」）
- シェルの `CLOUDFLARE_ENV` は、2 つのプロセスのどちらにも渡しません。残っていると、`vite` が `wrangler.jsonc` の dev などの設定で起動し、`ID` が `kan-game-local` につながらなくなるためです。kan/game には `cf dev --mode local` で、ローカルの設定も明示します。手元の開発は、いつもローカルの設定（この repo は `wrangler.jsonc` の最上位）で動きます
- 終了は `Ctrl+C` です。2 つとも止まり、roji のルートも取り消されます。どちらかが落ちた場合も、もう一方を止めて終了します。
- 初回と、マイグレーションを足した後は、起動の前に `npx wrangler d1 migrations apply tako-local --local` を実行してください。`dist` は要りません。
- cron（`wrangler.jsonc` の `triggers`）は自動では動きません。`curl "<画面の URL>/cdn-cgi/handler/scheduled?cron=0+14+*+*+*"` のように式を付けて起動します。

### ローカルの ID 基盤

ローカルでも、ID は本番と同じ経路（kan-game.app の ID 基盤と Cookie）で発行と検証をします。ログインを省く仕組みはありません。

- kan/game はこのリポジトリの隣（`../game`）に置きます。別の場所なら環境変数 `KAN_GAME_DIR` で指定します。kan/game 側で `npm install`、`npm run generate-key -- --dev-vars`、`npm run db:migrate:local` を済ませておきます。済んでいなければ `scripts/dev.mjs` は案内を出して止まります。
- API は dev registry で、別プロセスの ID 基盤（`kan-game-local`）に `ID` binding でつながります。ID の Cookie の検証には、kan/game の `.dev.vars` にあるローカル用の公開鍵を使います（`scripts/dev.mjs` が `ID_PUBLIC_KEYS` として渡す）。
- 名前を設定した状態の画面（デイリー、超級、ランキングへの参加）は、メニューの「プレイヤー名を設定」から名前を登録して確かめます。別の ID で確かめるときは、別のブラウザのプロファイルで開くか、引き継ぎコードで切り替えます。
- 記録はローカルの D1（`tako-local`）に、ID と名前は kan/game のローカルの D1 に入ります。
- roji 経由では、画面（roji の URL）とポータル（`localhost`）のホストが違うので、ID の Cookie を共有しません。ポータル（復旧コード、退会）を通して確かめるときは `npm run dev:all` で起動します。

## アーキテクチャ

パズルロジックはVue、DOM、Cloudflare Workers、永続化、表示処理から独立させます。

現在の責務分担は以下です。

```text
src/
  core/       盤面モデル・ルール・Solver・Generator・難易度分析・成績・タイマー・保存・同期キュー
  ui/         入力判定・ヒント表示補助・Region 表示補助・各画面のコンポーネント・盤面生成用の Web Worker
  worker/     Cloudflare Workers の API（認証・履歴・ランキング・共有・デイリー・超級・実績・通知）
  App.vue     画面表示と操作の連携
migrations/   D1 のマイグレーション
docs/
  DESIGN.md          ゲームルールと設計原則の正本
  DATA_CONTRACT.md   問題ID・保存データ・API・DB の契約
  NEXT_PHASE.md      現在の計画と進行状況
  MILESTONE.md       初期版の到達点
```

`src/core/` と `src/ui/` は現状フラットなファイル構成です。上記は厳密なディレクトリ指定ではありません。

実装上の理由があれば変更して構いませんが、この構成例に合わせるためだけの不要な抽象化やディレクトリは作らないでください。

### Core

`src/core/` は可能な限りpure TypeScriptとして実装します。

例外として `src/core/storage.ts` はブラウザの保存処理を扱います。パズルのルール・Solver・Generator から保存処理を参照せず、保存先へのアクセスは小さなインターフェース越しに行ってください。

Core の純粋なパズルロジックは以下の環境から利用できる状態を維持してください。

- ブラウザ
- テスト
- Web Worker（盤面生成に使用しています）
- Cloudflare Workers（共有・結果の検証・超級の準備で、サーバーもシードから盤面を再生成します）

Coreの関数は暗黙的なグローバル状態に依存せず、明示的な入力と戻り値を優先します。

問題生成など乱数を使用するアルゴリズムでは、可能な限りseed指定可能な乱数源を注入できるようにし、不具合を再現可能にしてください。

### UI

Vueコンポーネントは主に以下を担当します。

- 描画
- ユーザー操作
- アニメーション
- アクセシビリティ
- Coreの結果をプレイヤー向け表示へ変換すること

ゲームルールの正となる実装をVueコンポーネントへ置かないでください。

UIからCoreへ「この操作が可能か」を問い合わせることは構いませんが、同じルールをUI側で再実装しないでください。

### Worker

`src/worker/` に、認証・完了履歴の同期・公開ランキング・問題共有・デイリー・超級・実績・デイリーの通知（Web Push）の API と、翌日のデイリーの盤面を作る定期実行（`wrangler.jsonc` の `triggers`）があります。保存先は D1 です。API・DB の契約は `docs/DATA_CONTRACT.md` を正とし、変更するときは先に確認してください。

Worker は薄く保ちます。パズルの判定（盤面の再生成・問題IDの計算・正解の照合）は Core を呼び、Worker 側で再実装しないでください。

Workersが利用できるという理由だけで、Solverや問題生成をサーバーへ移さないでください。通常問題はクライアントで生成し、ID や名前がなくても、オフラインでも遊べる状態を維持します。

D1 のスキーマ変更はマイグレーションを追加して行い、適用済みのマイグレーションを書き換えないでください。リモートの D1 への適用とデプロイは、利用者の承認を得てから行ってください。

#### パッケージ `kan-game`（kan/game の ID の契約）

ID の契約（Cookie の検証、RPC の型、名前の規則、テスト用の偽物と Cookie）と姉妹作の一覧は、kan/game（<https://github.com/kan/game>）が配るパッケージ `kan-game` を依存として使います。使い方は kan/game の `docs/GAME_GUIDE.md`「依存として入れる」にあります。

| import する名前                     | 用途                                            |
| ----------------------------------- | ----------------------------------------------- |
| `kan-game/token`                    | Cookie の検証（`src/worker/auth.ts`）           |
| `kan-game/rpc`                      | `ID` binding の型と `GameService` の契約        |
| `kan-game/name-rules`               | 名前の規則                                      |
| `kan-game/games`                    | 姉妹作の一覧とリンク（`src/ui/other-games.ts`） |
| `kan-game/testing/fake-id-platform` | テスト用の `IdRpc` の偽物                       |
| `kan-game/testing/test-id-cookie`   | テスト用の鍵と Cookie                           |

- 版は `package.json` の `kan-game` で、kan/game の tag を semver で指します（`github:kan/game#semver:^<版>`）。上げるときは `npm install "kan-game@github:kan/game#semver:^<版>"` を実行します。Dependabot が git の tag の依存に更新の PR を出すかは、まだ確かめていません（1.1.0 は Dependabot を待たずに手で上げました）。kan-game の次の版が出たときに確かめます
- `kan-game` は TypeScript のソースのまま配られます。node で直接動かすスクリプトから import しないでください（node は `node_modules` の `.ts` の型を除去しません）。`scripts/legacy-migration.ts` は import しているので、`node scripts/migrate-legacy.ts` はもう動きません（移行は R4 で済んでいます）
- パッケージのコードは kan/game のテストが確かめるので、ここでテストベクターや名前の規則のテストを繰り返しません
- `kan-game` は自前のコードとして扱い、ライセンス一覧に載せません（`scripts/licenses-plugin.ts` の `OWN_PACKAGES`）

#### kan/game からの写し

`tests/kan-game/0001_initial.sql` は kan/game の `migrations/0001_initial.sql` の写しです（写し元のコミットは `1c89d35`。そのファイルを最後に変えた kan/game のコミットで、2026-11-22 に kan/game の `185f6e3` と比べ、差分がないことを確かめました）。書き換えず、kan/game の写し元が変わったら写し直し、ここのコミットも更新してください。

- `tests/legacy-migration.test.ts` が ID 基盤の D1 の代わりに使います。kan/game にマイグレーションが増えたら、写しを足すかを確かめてください

## ドメインモデル

ゲーム上の概念を明示的にモデル化してください。

たとえば以下です。

- board
- cell
- region
- piece
- player mark
- constraint
- logical move
- technique
- hint
- generated puzzle

UI由来の表現をゲーム状態として使用しないでください。

特に以下をゲーム状態の識別子として使用しないでください。

- CSS class
- 表示色
- Vueコンポーネントの状態
- 描画上の座標

RegionのIDと表示色は別概念です。

色をRegionの識別子として扱ってはいけません。

通常問題は8×8、デイリーと超級は10×10です。盤面サイズはこの2つだけで、Coreアルゴリズムの可読性を損なうような不要なマジックナンバー依存は避けてください。

ただし、将来使うか分からない任意サイズ対応のために複雑な汎用化を行う必要もありません。任意サイズの選択UIや、通常難易度の10×10化は行いません。

## Solverの分離

以下は別の責務として扱います。

### Complete Solver

Complete Solverは数学的な正しさを判定します。

主な責務は以下です。

- 解が存在するか
- 唯一解か
- 複数解か
- 現在のプレイヤー状態が矛盾しているか

探索・バックトラッキングを使用して構いません。

人間らしい解法を再現することより、正確性と十分な性能を優先します。

### Logical Solver

Logical Solverは、人間が理解・適用できる定石をモデル化します。

以下を行えるようにしてください。

- 適用可能な定石を発見する
- なぜその定石が適用できるかを表現する
- 関係するセルやRegionを示す
- 導出される×や確定配置を構造化データとして返す
- brute-forceの結果を人間向けヒントとして偽装しない

Logical Solverは以下で共有します。

- ヒント
- チュートリアル
- 難易度分析
- Generatorの評価
- 必要に応じたショートカットの妥当性確認

各Techniqueは独立してテスト可能にしてください。

Logical Moveには、UI側が推論を再構築しなくても説明・ハイライトできるだけの情報を含めてください。

## Puzzle Generator

問題生成はテスト時に再現可能でなければなりません。

基本 Generator と Logical Solver による初期の難易度評価は実装済みです。今後の変更でも以下の優先順位を維持してください。

1. 正しい問題を生成する（通常は8×8、デイリーと超級は10×10）
2. 可能なら構築時点で少なくとも1解を保証する
3. Complete Solverで唯一解を確認する
4. 対応済みの人間向け定石のみで解けることを確認する
5. 解法に関する統計情報を収集する
6. 難易度分類の精度・問題の多様性を改善する

問題生成は、無作為なRegionを大量に生成して解けるものを探す方法より、既知の正解配置からRegionを構築する方法を優先的に検討してください。

Generator自身の前提とは独立して、生成結果を必ず検証してください。

Generator は指定難易度に一致する候補が見つからない場合、近い評価の候補にフォールバックします（g1 と g2 は curated puzzle にもフォールバックします）。g3 と g4 は、どの試行も定石で解ける唯一解の盤面に届かなければ例外を投げます。選択難易度と実際の評価が常に一致する前提で UI やテストを書かないでください。

シードコードには Generator バージョンが含まれます。生成アルゴリズムを変更するときは、同じコードからの再現性と旧バージョンの扱いを確認してください。新規生成は g4、復元・共有・結果検証は g1、g2、g3、g4 を受け付け、コードの版で振り分けます。旧版の挙動を変更しないでください。版ごとの盤面は `tests/generator-version.test.ts` の固定ハッシュで守っています。Solver や難易度解析を変更するときも、このテストを通してください。

## テスト

以下には自動テストが必要です。

- ゲームルール
- Complete Solver
- Logical Solver
- 各Technique
- ヒント
- Generator
- 難易度分析
- プレイ時間・一時停止・再読み込み時の復元
- ローカル成績・ランキング・保存

最低限、以下をテストしてください。

- 正しい完成盤面
- 不正な完成盤面
- 隣接禁止
- 行制約
- 列制約
- Region制約
- 解なし
- 唯一解
- 複数解
- 各Logical Technique
- 矛盾したプレイヤー状態
- 誤った×
- Generatorが生成した盤面の妥当性
- Generator生成問題の唯一解
- 同一seedからの決定的な問題生成
- READY 画面・一時停止・再読み込みを挟んでも計時が正しいこと
- 同一クリアの重複記録防止と、未操作の問題をプレイ数へ含めないこと
- 同一シードコードの順位付けと匿名ユーザーセッションの保持

SolverやGeneratorの不具合を修正する場合は、可能な限りその状態またはseedを回帰テストとして追加してください。

ローカルの通常確認は `npm test` を使います。盤面生成の大量監査を含む `npm run test:full` は基本的にGitHub Actionsで実行します。Generator・Solverの変更や不具合調査で必要な場合は、ローカルでも `npm run test:audit` または `npm run test:full` を実行してください。既知の不具合seedは大量監査だけでなく通常テストへ追加します。

ドメインレベルで検証できる内容について、アニメーション時間などのUI実装詳細へ依存するテストは避けてください。

### Worker のテスト

`vitest.config.ts` の `projects` は 3 つです。`node`（Core と画面の補助）、`ui`（Vue の画面）、`worker`（Worker の API）。`worker` は `@cloudflare/vitest-plugin` の `cloudflareTest()` で、Workers のランタイム（workerd）の上で、ローカルの D1 に対して動きます（kan-game.app のゲームで共通の方式。kan/game の AGENTS.md「テスト」）。

- Worker のテストのファイルは、`vitest.config.ts` の `workerTests` に並べます。並べ忘れると `node` で動き、`cloudflare:workers` が読めずに落ちます
- 設定は `tests/wrangler.jsonc` を読みます。`main` は本物の入口（`src/worker/main.ts`）で、`database_id` はダミーです。テスト用の binding を足したら `tests/env.d.ts` に型を足します
- D1 はテストファイルごとに別で、空から始まります。各ファイルの `beforeAll` で `migrateTestDatabase`（`tests/migrations.ts`）を呼び、`migrations/` を当てます。途中のマイグレーションの直前にデータを入れるテストは、`migrateTestDatabase(db, { "0004_….sql": async () => … })` の形で書きます
- 認証は本物の経路で確かめます。`tests/worker-env.ts` の `fetchAs` は、`session.account` の ID で署名した Cookie を付けて `index.ts` の `fetch` を呼びます。kan-game.app の ID は UUID なので、テストの ID は `testAccount("名前")` で作ります。認証を差し替える mock は使いません
- `GameService` と `exports.default` は、`cloudflare:workers` の `exports` から本物の入口として呼べます（`tests/entrypoint.test.ts`）
- workerd にはファイルシステムがありません。リポジトリのファイルを読むテストは、`../wrangler.jsonc?raw` のように Vite の import で読みます
- `@cloudflare/vitest-pool-workers` は `@cloudflare/vitest-plugin` に改名され、旧名は更新されません。旧名を入れないでください
- `Proxy environment variables detected` の警告は、プロキシのある環境で出るだけで、テストには影響しません

## 入力と操作

入力仕様は `docs/DESIGN.md` を参照してください。

ジェスチャー認識と、それによって実行されるゲーム操作は分離してください。

たとえばpointer event内にタコ配置ルールを書くのではなく、

```text
long press
    ↓
commit piece
    ↓
Coreへ操作要求
```

のように変換してください。

スマートフォンのタッチ操作を第一に設計します。

開発・デバッグ用としてマウスでも十分操作できるようにしてください。

テキスト選択、コンテキストメニュー、ズーム等のブラウザ標準操作を抑制する場合は、ゲーム操作を妨げる箇所だけに限定してください。

アクセシビリティを理由なく広範囲に無効化しないでください。

## アクセシビリティと視覚設計

Regionの色分けは重要なUXですが、ゲーム状態を色だけに依存させてはいけません。

以下を維持してください。

- 明確なRegion境界
- 隣接Region間の十分な識別性
- タコと×の明確な表示
- 誤答マークの識別性
- 適切なフォーカス・操作状態

Region色を完全なランダムで独立して割り当てないでください。

隣接Regionとの識別性を考慮してパレットを割り当てます。

アクセシビリティ改善によって、盤面が過度に騒がしくならないよう注意してください。

## 永続化

ローカル保存が基本です。ID や名前がなくても、オフラインでも、プレイ・保存・成績の閲覧ができる状態を維持してください。

端末に保存する対象は以下です。

- プレイ中の盤面
- クリア履歴
- ヒント使用数
- ミス数
- READY・一時停止状態と経過時間
- 匿名のローカルユーザー ID とプレイ履歴
- 設定（自動×・難易度の選択・効果音・振動）
- 未送信の記録（同期キュー）

設定を追加するときは同じ方針で保存してください。

kan-game.app の ID を持つ端末の完了記録は、プレイヤー名の設定前からサーバーへ同期します。ランキングへの公開は、名前と公開への同意を設定したあとのクリアに限ります。プレイ中の盤面は同期しません。同期・公開・退会の規則と保存データの版は `docs/DATA_CONTRACT.md` を正とします。ローカルの匿名ユーザー ID を、サーバーでの所有権の証明に使わないでください。所有権の証明に使うのは、ID の Cookie（ID 基盤が署名したもの）だけです。

永続化処理は小さなインターフェースの背後へ分離し、将来的に保存方式を変更できるようにします。

プレイ中状態と完了済みの結果は分けて保存します。タイマーと成績を変更するときは、`docs/DESIGN.md` のクリア・統計・永続化の仕様を確認し、境界条件を回帰テストにしてください。

保存データの形式を変えるときは版を上げ、旧版からの移行と、破損したデータの扱いをテストしてください。

## パフォーマンス

盤面は8×8または10×10と小規模です。

まず単純で正しいアルゴリズムを優先してください。

ただしGeneratorは1つの盤面を作る間に、多数の候補盤面でSolverと難易度解析を呼びます。この経路を変更するときは、変更の前後で生成時間を計測してください。計測の記録は `docs/PERFORMANCE.md` と `docs/GENERATOR_AUDIT.md` にあります。

SolverやGeneratorをVueのリアクティビティ等へ不要に結合せず、実測して問題が確認されてから最適化してください。

通常問題の生成はWeb Workerで行っています。生成が重くなった場合も、サーバーへ移す前にクライアント側での改善を検討してください。

## コード品質

以下を優先します。

- 小さく責務の明確なモジュール
- 明示的な型
- パズル状態変換におけるpure function
- 可能な範囲でimmutableな戻り値
- パズルの概念に基づいた命名
- 構文ではなく、非自明な推論を説明するコメント

以下を避けてください。

- 過剰なフレームワーク抽象化
- 不要なDI framework
- ゲームルールの重複実装
- magic coordinate
- Coreと表示処理の密結合
- テストやコメントにしか存在しないゲームルール

変更を完了と判断する前に、format（`npm run format:check`）、type check（`npm run typecheck`）、関連テストを実行してください。CI も format の崩れで落ちます。

## スコープ管理

初期版（[`docs/MILESTONE.md`](docs/MILESTONE.md)）に加えて、アカウント、履歴の同期、公開ランキング、問題共有、デイリー、超級、実績、デイリーの通知は実装済みです。現在の計画と進行状況は [`docs/NEXT_PHASE.md`](docs/NEXT_PHASE.md) を確認し、`docs/DESIGN.md` の設計原則に沿って進めてください。

以下を先回りして実装しないでください。

- 課金
- 広告
- 消費アイテム
- ソーシャル機能
- リアルタイム対戦・協力プレイ
- 高度な難易度システム
- 追加ゲームルール
- 8×8と10×10以外の盤面サイズ

合理的な将来拡張を意図的に妨げる必要はありませんが、将来使うかもしれないという理由だけで実装を複雑化しないでください。

判断に迷った場合は、`docs/DESIGN.md` の設計原則を維持できる最も単純な実装を選択してください。
