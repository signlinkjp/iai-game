# IAI!! PRO通信対戦・サーバー認証設計（未実装・未配備）
既存の端末側StoreKit権利チェックを維持。公開Realtimeは購入の認可境界ではない。自己申告、localStorage、公開キーを権利として信頼しない。
1. IAI専用の検証環境と認証済みユーザー識別子を決定。既存共有Supabaseの設定変更禁止。新規課金なし。
2. ネイティブStoreKitの検証済みTransactionのJWS・アカウント紐づけをサーバーに渡すブリッジを追加。秘密鍵はサーバーのみ。
3. Apple公式の署名検証ライブラリ等で証明書チェーン、bundle ID、product ID（jp.signlink.Iai.pro）、環境、失効/返金、アカウント紐づけを確認。旧購入の復元・移行も設計。サーバー管理の購入権利のみを使用。
4. 短命の認証済みセッションで対戦を認可。クイック2人、部屋2〜4人、無料QR2人・1招待1試合。人数・招待消費・所属・失効をサーバー側の原子的処理で検証。
5. PROは専用private channelとRLSで、本人の所属・購入権利に基づき送受信を許可。認証失敗時fail closed。既存の公開チャネルに同名トピックを作っても正規試合としない。
6. 反応時間のクライアント申告は不正防止を保証しない。ランキング・賞金用途は別審査。
実装前提: Apple識別情報、取引JWSを取得するブリッジ、専用の認証環境。鍵や購入情報をGitHubに保存しない。
検証条件: 未購入、改ざんJWS、別アプリ/商品、返金、復元、購入権利横取り、期限切れ、5人目、別部屋へのアクセス、招待再利用、通信断、使用量上限。
段階配信: Build 12用の旧QR Web入口を維持し、v2ゲストは別入口に分離。新旧の実機組み合わせを検証し、移行確認後に旧入口を終了。
公式資料: https://developer.apple.com/documentation/storekit/validating-receipts-with-the-app-store
https://developer.apple.com/documentation/AppStoreServerAPI
https://supabase.com/docs/guides/realtime/authorization
https://supabase.com/docs/guides/realtime/settings
本ファイルは設計のみ。認証バックエンド、ネイティブブリッジ、RLSは未実装・未配備。
