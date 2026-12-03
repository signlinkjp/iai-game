# IAI!! 3D — A案リアル3Dプロトタイプ

『IAI!!』の「見合い → 気迫 → 一閃 → 0ms早抜き勝負」のルールのまま、写実3Dモデルで組んだ
iPhone Safari 用の試作です。`index.html` を開くだけで遊べます（縦画面 390×844 想定）。

- モデル: Grab3D「Samurai」「Kunoichi」（CC0 / public domain, AI-assisted）
  - `assets/samurai.glb` … 元 14.7MB / 295k tri → gltf-transform で簡略化＋Draco圧縮して 1.8MB
  - `assets/kunoichi.glb` … 元 14.8MB → 1.2MB
- 描画: three.js r169（`vendor/` に同梱、CDN不要）
- 骨格: 両モデルとも Mixamo 準拠ボーン。腕・脚は 2ボーンIK、刀は右手のグリップ位置に追従
- 音: WebAudio で生成（音声ファイルなし）
- UI素材: 本家 IAI!! の筆文字ロゴ・フォント（assets/）

## 操作
- タイトルの「はじめる」→「見合い…」→ 画面のどこでもいいので合図「斬」でタップ
- 合図前のタップはお手付き（相手の一本）

## 試作の割り切り
- 元モデルは腰の刀が胴体メッシュに溶接されているため、抜刀時は「鞘（元モデル）＋手に持つ刀（別生成）」の
  二刀に見える瞬間があります（A案の既知の制約）。
- 敗者の倒れは膝崩れ→前倒れの簡易モーション。
