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

## 2026-12-03 追加実装と検証
- ios/App/App/AppDelegate.swift: onlinePurchaseEvidence を追加。IAIのbundle・商品ID、非消耗型、端末で検証済み、失効なしの取引に限定してJWSを取得する。既存購入・復元処理は変更しない。iOS正式コンパイル未実施。
- server/iai-pro/purchase-authorizer.mjs: サーバー側認証済みアカウント、Apple署名検証、対象アプリ/商品/環境、非消耗型、アカウントトークン一致、App Store Server APIでの再照会、失効/返金拒否を組み合わせた購入適格性判定。60秒の判定期限。ルーム入場トークンは未発行。
- server/iai-pro/apple-adapter.mjs: Apple公式SignedDataVerifierのアダプター。信頼済みAppleルート、オンライン検証、環境を固定。SDKの依存導入、実Apple認証、Authセッション取得、専用RLS/private channel、ルーム入場認可は未接続。実購入JWSは取得・送信していない。
- tests/pro-purchase-authorizer.test.mjs: 18ケースを模擬依存で検証し18/18合格。暗号署名自体の実検証ではない。
- 旧購入でappAccountTokenがない場合とファミリー共有は安全側でオンライン判定を拒否。購入済みユーザーの既存ローカル機能は維持。移行とアカウント紐づけの正当な実装が正式配布の必須条件。追加購入を要求しない。
- index.html: IAI_PRO_ONLINE_RELEASE_READY=falseでドラフトのPRO通信を停止。無料QRおよびCPU・同一端末対戦にはこのゲートを適用しない。構文検査と無料/購入済み双方の配布ロック2/2合格。単に定数をtrueへ変えるだけでは認証完了にならない。
- 現行IAI通信先は接続済みSupabaseアカウントのプロジェクト一覧に存在せず、直接照会も権限拒否。実行環境では対象ホストのDNS解決失敗。実通信は未合格。
- tools/realtime-public-smoke.mjs: Node 22で実WebSocket2接続・双方向broadcastを確認する試験。環境変数 IAI_REALTIME_URL と IAI_REALTIME_PUBLISHABLE_KEY を設定したネットワーク接続可能な環境で node tools/realtime-public-smoke.mjs を実行。未実行。これは無料通信基盤の試験に過ぎず、別途PROの専用認証済みチャネルや実機試験が必要。
- 正式配布保留。main、Build 12、共有サーバー設定、課金設定、TestFlight、Actionsは変更/実行なし。

## 2026-12-03 管理接続回復後の実DB作業
- games-realtime (siivncidktbuyqwsjeqd) ACTIVE_HEALTHY、管理API・SQL接続成功。
- 既存 public テーブル、Edge Functions、realtime RLSポリシーは空。auth.users 0件。
- iai_private の pro_grants / rooms / members と service_role 専用 RPC iai_admit_v1 / iai_record_grant_v1 を実DBに追加。SQLは server/iai-pro/ に保存。全3テーブルRLS有効、anon/authenticatedにschema使用・RPC実行権限なし。Realtimeポリシー・共有設定変更なし。
- 実DBの service_role で合成fixtureを使った14検査グループ合格。未購入、購入ID使い回し、期限、環境、4人入場、5人目拒否、クイック2人上限、閉鎖、再入場等。全fixtureはトランザクションでrollbackし、auth.users/grants/rooms/members全0件を確認。
- Security Advisor: INFO 3件（非公開テーブルにRLSポリシーなし）。意図したdeny-by-default。警告・重大指摘なし。
- 購入検証結果から2 RPCを呼ぶ admission-handler.mjs を保存。模擬HTTP 10/10。実Apple SDK/認証セッション/秘密鍵/Edge Function未接続。自動クイックマッチのサーバー側実装、ルーム開始・終了・更新、セッション失効、private channel認可とクライアント接続は未完成。
- 実行環境のDNSは依然として対象Realtimeホストを解決できない。管理APIと実DBの成功はWebSocket対戦の成功ではない。無料QR、クイック、4人の実通信試験未実施。
- 既存Build 12、main、PRO配布ロック、既存共有Realtime設定を保持。正式配布なし。

## 継続作業: サーバー側クイック・ルーム管理
- 実DBの iai_private.quick_queue、service_role 専用 iai_quick_v1 / iai_room_state_v1 を追加。SQLは server/iai-pro/iai_quick_lifecycle_v1.sql。共有Realtime設定、他ゲームのテーブル・ポリシーは未変更。
- クイックは購入権利が有効な待機者を先着順で2人組にする。相手の指定なし、CPU補充なし。IAI専用のトランザクションロックで二重割当を抑止。待機期限30秒、ルーム期限10分。現状はDB入場管理のみ、WebSocketには未接続。
- ルームは所属者のみ状態取得、ホストのみ開始、定員全員の有効購入権利を確認、所属者による中断、開始後の新規参加拒否。実際の端末準備/合図の確認は別途必要。
- 実DBの合成fixtureによる19検査グループPASS（未購入拒否、自分とのマッチ拒否、4人を独立した2組へ割当、同じ部屋の取得、無関係者拒否、ホスト限定開始、退出、期限切れ、4人開始、途中参加拒否など）。同時実行負荷試験は未実施。rollback後に auth.users / grants / rooms / members / queue 全0件を確認。
- admission-handler.mjs を room / quick / state の実DB RPC契約へ更新。クライアントが送った user_id / environment は無視。認証結果のみを使用。模擬HTTP 16/16 PASS、tests/iai-admission-routing.test.mjsに保存。実HTTPデプロイではない。
- Apple SDK・App Store Server APIの鍵・Authの実セッション・既存購入の移行・private channel・クライアント接続・期限切れの継続管理/掃除は未完成。直接ネットワーク接続はDNS失敗を再確認。QR・クイック・4人の実WebSocket試験は未合格。全合格までPRO配布ロックを維持する。

## 2026-12-03 接続障害対策
- プロジェクトURLは既存ソースと管理APIで一致。作業コンテナでは games-realtime と github.com の両方がDNS解決できず、Supabase固有障害と断定できない。
- 実DBに iai_private.can_broadcast_v3 と iai_pro_v3_broadcast_read/write を追加。対象topicは iai-pro-v3:<room UUID> のみ、ログインユーザー本人の有効なsession・購入権利・所属・room有効期限を確認。匿名、別room、他ゲームtopic、期限切れを拒否。非公開テーブルへの直接SELECTは禁止。実DB合成fixtureで権限検査合格。既存public channelの全体設定は未変更。公式資料: https://supabase.com/docs/guides/realtime/authorization および https://supabase.com/docs/guides/realtime/concepts 。認可キャッシュの再評価にはJWT更新/再接続が必要。実WebSocketでの認可と失効検証は未実施。
- 実DBに service_role 専用 iai_check_session_v1 を追加。合成fixtureによる正しいsession、存在しないsession、別人、期限切れの4検査合格。一般ユーザーはRPC実行不可。
- 管理者専用 iai-transport-smoke Edge Function v1を配備、ACTIVE・verify_jwt=true確認。POSTのみ、さらにservice-role JWT一致を要求。既存公開キーとランダムな隔離topicでHTTPSと2 WebSocket間の双方向通信を検査する。ユーザーデータなし。ソース server/iai-pro/diagnostics/iai-transport-smoke/index.ts。実行結果未取得。管理画面のTestでservice_roleを選びPOSTする必要がある。公開通信基盤の診断でありゲーム対戦検証ではない。
- node-runtime.mjs: 既存Apple署名検証・入場handlerに実Supabase Auth / REST RPCとApple API clientを接続するサーバー側adapter。設定が欠ければ起動失敗。Node 22向け、構文検査のみ。Apple公式SDK 3.1.0を候補として確認したが依存導入/lockfile/ホスト配備なし。Supabase Edge RuntimeのX509互換性に関する報告 https://github.com/supabase/edge-runtime/issues/761 があるためApple検証を安易にEdgeへ配備しない。
- 実Apple認証に必要: App Store ConnectのIn-App Purchase鍵（Key ID、Issuer ID、p8）、対象App ID、信頼済みApple DERルート証明書、検証ホストと認証済み実ユーザー/取引。既存鍵の有無を管理者画面で確認し、秘密鍵をチャットやGitHubに保存しない。https://developer.apple.com/help/app-store-connect/configure-in-app-purchase-settings/generate-keys-for-in-app-purchases
- 既存購入のaccount token移行、端末側private channel接続、JWT短命化・更新/失効、実通信検証は未完成。公開・TestFlight・課金プラン変更なし。PROロックを解除しない。
