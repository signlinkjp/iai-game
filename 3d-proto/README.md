# IAI!! 3D ｜ 月夜の決闘場（本体統合版）

『IAI!!』の**本体そのもの**に、月夜の和風決闘場で戦う 3D ステージを載せた試作です。
ルール・判定・音声・設定・言語・通信/QR・戦績はすべて本体のコードが動かしており、
3D は「見せ方」だけを担当します（反応速度の計測と勝敗判定は 3D 側では一切行いません）。

- 公開プレビュー: https://signlinkjp.github.io/iai-game/3d-proto/
  （Safari / Chrome でそのまま遊べます。`file://` で開くと ES module と GLB が読めません）
- 動作環境: WebGL 2 が使えるブラウザ。使えない場合は自動で従来の 2D 表示に戻ります。

## 何が入っているか

| 本体の機能 | 3D 版 |
| --- | --- |
| タイトル／ホーム、遊び方、設定、プライバシー、Pro案内 | そのまま |
| CPU戦（初級・中級・達人）、1台2人対戦、4人一斉早抜き | そのまま（3D は 1〜4 体を同時に描画） |
| QRコード招待対戦、オンライン対戦（クイック1vs1／2〜4人） | そのまま（合図・判定の同期は本体） |
| 12言語、VOICEVOX の12ボイス、書体、BGM/効果音/バイブ | そのまま |
| ベストタイム・勝率・段位・ランキング・シェア | そのまま（結果画面も本体） |
| キャラクター8種・7色の衣装（PRO） | 5体は 3D モデル（侍・忍者・くノ一・**将軍**・**浪人**）、3体は侍モデルで代用。衣装7色は 3D マテリアルに反映 |

## 3D ステージ

- **キャラクター（CC0 / パブリックドメイン、Grab3D）**
  - `assets/samurai.glb` … Samurai（赤漆塗りの甲冑に金の金具）
  - `assets/kunoichi.glb` … Kunoichi（藍の忍び装束に紅の帯）
  - `assets/ninja.glb` … Ninja（藍の忍び装束に柿色の帯。刀は背中）
  - **将軍（SHOGUN）** … `assets/samurai.glb` の体を黒漆＋金具に塗り替え（`clothing: 'shogun'`）、
    金の鍬形＋日の丸前立の兜、大袖、胸の紋、長い太刀（`tachi`）を載せた4体目。`js/shogun.js` が骨に装着します。
  - **浪人（RONIN）** … 同じ侍の体から**兜を外した**5体目。`js/ronin.js` が兜の三角形（鉢・前立・
    吹返・錣）を、鉢巻の下に隠れる滑らかな切り口で落とし、その上に頭部を作り直します。
    ツルッとした殻ではなく、頭蓋に沿って毛束の起伏をつけた髪の塊（`makeCap`）＋流れに沿って
    抜く毛束カード（`makeFlowCards`／`makeFringeCards`）＋生え際と襟足の遊び毛で構成し、
    頂部で毛を集めて元結（`makeTopknot`・紙縒り付き）に、額から後頭部へ巻く布の鉢巻
    （`makeBand`・織り目・皺・結び目と垂れ）を重ねます。ジオメトリもテクスチャも実行時に
    生成するのでダウンロードは増えません。刀・鞘・構え・Mixamo モーション・7色は侍と
    まったく同じ。鉢巻は衣装のメイン色を布らしく落とした色になります。
  - 元ファイルは 14MB 前後あるため、`gltf-transform`（Draco + WebP 1024px）で 1.2〜1.8MB に軽量化して同梱。
  - 追加するときは `js/fighter-config.js` の `FIGHTERS` に `url` を1行足すだけ。`url: null` のキャラは
    従来どおり 2D 表示（または `fallback` の 3D モデル）になります。
- **衣装7色**（蒼・紅・黒・白・翠・金・紫）: 元テクスチャは肌・髪・布・金具が1枚に焼き込まれているため、
  `js/clothing-material.js` が色域（チャンネル比）で布と金具だけを選んで着色します。肌と髪は残ります。
- **骨格**: Mixamo 準拠の共通ボーン。腕・脚は2ボーンIK、刀は右手のグリップに追従。
  背中に刀がある忍者は、抜刀の開始位置を肩口に置いています（腰の鞘は非表示）。
- **Mixamo の剣術モーション**: `tools/fbx2clip.py` が Mixamo の FBX を軽量 JSON クリップ
  (`assets/mixamo/clips.json`) に変換し、`js/mixamo.js` が骨の向き（スイング）を合わせて
  Grab3D の A ポーズ骨格に載せ替えます（ツイストは休ませて破綻を防ぐ）。使うところ:
  見合い（`idle` / `crouch`）・一閃の胴のひねり（`slashGreat` ほか）・敗北ダウン（`deathSword` ほか）・
  決着後の納刀（`sheath`）と勝ち名乗り（`victory`）。変換は `python3 tools/build-clips.py`。
- **演出**: 見合いの呼吸 →「斬」で抜刀 → 一閃 → 斬撃の軌跡・火花・カメラシェイク → 残心。
  反応速度は本体の計測値をそのまま受け取り、勝者の抜刀開始と斬撃の時刻に使います。
- **見合いのカメラ**: 毎ラウンド、必ず左右対称の基準カメラ（`setCamForCount`）から始まります。
  前のラウンドの勝者アップ（寄り・パン）は `idle()` で必ず解除するので、2本目以降も正面から見合います。
- **タイトル／オープニング**: 静止画ではなく、同じ月夜の決闘場が本編の背後でライブ描画されます。
  二人が構えて待機し、カメラがゆっくり寄り引きする中にタイトル文字とボタンが重なります。
  オープニングでは「斬」の瞬間に3Dの刃が交差し、ロゴの閃光と重なります（`title()` / `opening()` / `clash()`）。
- **ネイティブ同梱**: `tools/build-3d-proto.mjs` が `www/` も同じ3D版で書き出すため、
  TestFlight / Google Play のアプリとブラウザ試遊版は常に同一になります。

## 構成

```
3d-proto/
  index.html            ← tools/build-3d-proto.mjs が index.html から生成（手で編集しない）
  js/stage3d.js         ← 3D ステージ本体（show / idle / cue / round / hide / preview）
  js/character.js       ← GLB ローダー（1回パースして SkeletonUtils で複製）
  js/clothing-material.js ← 7色の衣装着色シェーダー
  js/fighter-config.js  ← キャラ台帳（GLB パス・鞘の位置・色パレット）
  js/rig.js / scene.js / props.js / poses.js
  vendor/               ← three.js r169 + GLTFLoader + DRACOLoader + SkeletonUtils
  assets/               ← GLB・筆文字・フォント・VOICEVOX・背景
```

`index.html`（本番アプリ）を変更したら、必ず:

```sh
node tools/build-3d-proto.mjs     # 3d-proto/index.html と www/ を再生成（フックが無ければ失敗する）
node --test tests/basic.test.mjs tests/3d-integration.test.mjs
python3 tools/e2e-3d.py           # Playwright 390x844 で通しプレイ（要 playwright）
python3 tools/e2e-3d-rounds.py    # 2本目以降の見合いカメラ・3Dオープニング・コンソール0件
```

## 試遊版について

GitHub Pages には StoreKit が無いため、既存の `SAFARI_TRIAL`（通常は無効）を Web だけ有効にしています。
キャラクター8種・7色・CPU中級/達人・4人一斉・オンラインがすべて試せます（画面に「試遊版」と表示）。
iOS ネイティブとしてビルドした場合は従来どおり PRO が必要です。

## 既知の制約

- 浪人は侍の体から兜のポリゴンを取り除いて作っているため、頭頂部はモデルに無く、髪の塊で作り直しています。
  そのため頭の形は元モデルの頭蓋ではなく楕円体からの近似で、至近距離では毛束がやや単純に見えます
  （ゲーム中のキャラサイズでは髪として読めます）。生え際は鉢巻の下に隠しています。
- 元モデルの腰の鞘は胴体メッシュに溶接されているため、抜刀時に「鞘＋手に持つ刀」が一瞬二刀に見えます。
- 武将侍・殿様・おとぼけ殿はまだ GLB が無いため侍モデルで表示されます（`fighter-config.js` で差し替え可）。
- 4人の場合は左右2体ずつ奥行きをずらして配置します。
