/**
 * Glossary terms for /glossary/. Drafted from the Sybil reserve
 * (wave3 B6 + D-glossary-50-more), curated 2027-01-01: duplicates,
 * off-topic and outdated entries (Tポイント, LINE Pay, 仮想通貨 etc.)
 * removed, definitions corrected (e.g. 自賠責保険 covers bodily injury
 * only, 児童手当 now runs to high-school age). Figures kept only where
 * they are stable legal basics.
 */
import type { CategoryId } from "./data";

export interface GlossaryTerm {
  term: string;
  reading: string;
  definition: string;
  category: CategoryId;
}

export const GLOSSARY: GlossaryTerm[] = [
  // ポイ活・ポイント
  { term: "ポイント還元", reading: "ぽいんとかんげん", definition: "購入金額の一部がポイントとして戻る仕組み。還元率は支払い方法や店舗で変わります。", category: "points" },
  { term: "ポイントサイト", reading: "ぽいんとさいと", definition: "広告やサービスの利用でポイントが貯まる仲介サイト。経由した購入や申し込みでポイントが付きます。", category: "points" },
  { term: "キャッシュバック", reading: "きゃっしゅばっく", definition: "支払い金額の一部が現金や残高として返ってくる特典。付与時期と条件の確認が必要です。", category: "points" },
  { term: "Vポイント", reading: "ぶいぽいんと", definition: "三井住友カードなどを中心に貯まる共通ポイント。旧Tポイントと統合されました。", category: "points" },
  { term: "Pontaポイント", reading: "ぽんたぽいんと", definition: "ローソンなどで貯まる共通ポイント。au PAYなどとも連携しています。", category: "points" },
  { term: "楽天ポイント", reading: "らくてんぽいんと", definition: "楽天市場や提携店で貯まる・使えるポイント。期間限定ポイントは失効に注意が必要です。", category: "points" },
  { term: "dポイント", reading: "でぃーぽいんと", definition: "NTTドコモのサービスや提携店で貯まるポイント。期間・用途限定ポイントもあります。", category: "points" },
  { term: "QRコード決済", reading: "きゅーあーるこーどけっさい", definition: "スマホでQRコードやバーコードを使って支払うキャッシュレス決済の方式。", category: "points" },
  { term: "電子マネー", reading: "でんしまねー", definition: "事前にチャージして使うプリペイド型の決済手段。交通系ICやnanacoなどがあります。", category: "points" },
  { term: "チャージ", reading: "ちゃーじ", definition: "電子マネーやQR決済の残高へ入金すること。カードからのチャージが還元対象かは組み合わせで決まります。", category: "points" },
  { term: "ポイント交換", reading: "ぽいんとこうかん", definition: "あるポイントを別のポイントやマイルへ移すこと。交換レートと最低単位、期限の確認が必要です。", category: "points" },
  { term: "マイル", reading: "まいる", definition: "航空会社の利用で貯まるポイント。特典航空券や商品への交換に使えます。", category: "points" },
  { term: "エントリー", reading: "えんとりー", definition: "キャンペーン参加のために事前に申し込む手続き。エントリー前の購入が対象外になる場合があります。", category: "points" },
  // お金
  { term: "クレジットカード", reading: "くれじっとかーど", definition: "後払い方式のカード。利用額に応じてポイント還元があるものが多くあります。", category: "money" },
  { term: "デビットカード", reading: "でびっとかーど", definition: "支払いと同時に銀行口座から引き落とされるカード。", category: "money" },
  { term: "口座振替", reading: "こうざふりかえ", definition: "公共料金などを銀行口座から自動で引き落とす支払い方法。", category: "money" },
  { term: "NISA", reading: "にーさ", definition: "少額投資非課税制度。一定の投資枠の中で得た利益に税金がかかりません。", category: "money" },
  { term: "iDeCo", reading: "いでこ", definition: "個人型確定拠出年金。掛金が所得控除の対象になる私的年金制度です。", category: "money" },
  { term: "投資信託", reading: "とうししんたく", definition: "多くの投資家から集めた資金を専門家が運用する金融商品。信託報酬などのコストがかかります。", category: "money" },
  { term: "ふるさと納税", reading: "ふるさとのうぜい", definition: "自治体への寄附で税額控除が受けられる制度。自己負担分を除き、所得税・住民税から控除されます。", category: "money" },
  { term: "確定申告", reading: "かくていしんこく", definition: "1年間の所得と税額を計算して税務署へ申告する手続き。医療費控除などの還付申告にも使います。", category: "money" },
  { term: "医療費控除", reading: "いりょうひこうじょ", definition: "1年間の医療費が一定額を超えた場合に、所得から差し引ける控除。確定申告が必要です。", category: "money" },
  { term: "ワンストップ特例", reading: "わんすとっぷとくれい", definition: "ふるさと納税で確定申告をせずに控除を受ける申請制度。寄附先が年間5自治体以内の場合に使えます。", category: "money" },
  { term: "年会費", reading: "ねんかいひ", definition: "クレジットカードなどを保有するために毎年かかる費用。永年無料や条件付き無料のカードもあります。", category: "money" },
  // 通信・インフラ
  { term: "格安SIM", reading: "かくやすしむ", definition: "大手キャリアの回線を借りて低価格で提供される携帯サービス（MVNO）の通称。", category: "telecom-infra" },
  { term: "MVNO", reading: "えむぶいえぬおー", definition: "大手キャリアから回線を借りて携帯サービスを提供する事業者。", category: "telecom-infra" },
  { term: "MNP", reading: "えむえぬぴー", definition: "電話番号を変えずに携帯会社を乗り換える制度（番号ポータビリティ）。", category: "telecom-infra" },
  { term: "eSIM", reading: "いーしむ", definition: "端末に内蔵されたSIM。物理カードなしで回線の切り替えや追加ができます。", category: "telecom-infra" },
  { term: "光回線", reading: "ひかりかいせん", definition: "光ファイバーを使う固定回線インターネット。転用・事業者変更で乗り換える方法があります。", category: "telecom-infra" },
  { term: "転用", reading: "てんよう", definition: "フレッツ光から光コラボレーションへ、回線はそのままで契約先を変える手続き。", category: "telecom-infra" },
  { term: "セット割", reading: "せっとわり", definition: "スマホと光回線などを同じ事業者で契約すると料金が割引になる仕組み。", category: "telecom-infra" },
  { term: "違約金", reading: "いやくきん", definition: "契約期間中に解約したときにかかる料金。携帯・光回線では月額1か月分までに制限されています。", category: "telecom-infra" },
  { term: "テザリング", reading: "てざりんぐ", definition: "スマホの通信回線をパソコンなど他の端末と共有する機能。", category: "telecom-infra" },
  // 買い物・外食
  { term: "クーポン", reading: "くーぽん", definition: "割引や特典を受けるための券やコード。利用条件と期限の確認が必要です。", category: "shopping-food" },
  { term: "タイムセール", reading: "たいむせーる", definition: "時間を区切って行われる値下げ販売。ECサイトではエントリーが必要な場合があります。", category: "shopping-food" },
  { term: "定期便", reading: "ていきびん", definition: "商品を定期的に届ける購入方式。初回割引がある一方、解約条件の確認が重要です。", category: "shopping-food" },
  // 旅行・レジャー
  { term: "早割", reading: "はやわり", definition: "早めの予約で航空券や宿泊料金が割引になる仕組み。変更・取消条件が厳しい場合があります。", category: "travel-leisure" },
  { term: "ETC割引", reading: "いーてぃーしーわりびき", definition: "高速道路のETC利用で適用される割引。時間帯や曜日で条件が変わります。", category: "travel-leisure" },
  // 行政・自治体
  { term: "マイナンバーカード", reading: "まいなんばーかーど", definition: "個人番号と顔写真が記録された公的な本人確認カード。行政手続きや証明書のコンビニ交付に使えます。", category: "government" },
  { term: "マイナポータル", reading: "まいなぽーたる", definition: "行政手続きのオンライン申請や情報確認ができる政府のサイト。", category: "government" },
  { term: "給付金", reading: "きゅうふきん", definition: "国や自治体が対象者へ支給するお金。申請が必要なものが多く、期限があります。", category: "government" },
  { term: "補助金", reading: "ほじょきん", definition: "特定の支出に対して国や自治体が費用の一部を補助する制度。予算上限で早期終了する場合があります。", category: "government" },
  { term: "高額療養費制度", reading: "こうがくりょうようひせいど", definition: "1か月の医療費自己負担が上限を超えた分が払い戻される公的医療保険の制度。", category: "government" },
  { term: "住民票の写し", reading: "じゅうみんひょうのうつし", definition: "住所や世帯を証明する書類。マイナンバーカードがあればコンビニでも取得できます。", category: "government" },
  { term: "転入届", reading: "てんにゅうとどけ", definition: "引っ越しで新しい市区町村に住み始めたときの届出。引っ越し後14日以内に提出します。", category: "government" },
  // 車
  { term: "車検", reading: "しゃけん", definition: "自動車が安全基準に適合しているかを確認する検査。満了日の2か月前から受けられます。", category: "car" },
  { term: "自賠責保険", reading: "じばいせきほけん", definition: "加入が義務づけられた自動車保険。事故の相手への対人賠償を補償します（対物は対象外）。", category: "car" },
  { term: "任意保険", reading: "にんいほけん", definition: "自賠責保険を補う任意加入の自動車保険。対人・対物賠償や車両保険などを選べます。", category: "car" },
  { term: "自動車重量税", reading: "じどうしゃじゅうりょうぜい", definition: "車検時にまとめて納める税金。車両重量や環境性能で税額が変わります。", category: "car" },
  { term: "自動車税種別割", reading: "じどうしゃぜいしゅべつわり", definition: "排気量などに応じて毎年納める地方税。登録から年数が経つと重課される場合があります。", category: "car" },
  { term: "ノンフリート等級", reading: "のんふりーととうきゅう", definition: "自動車保険の等級制度。無事故が続くと等級が上がり、保険料が安くなります。", category: "car" },
  { term: "カーリース", reading: "かーりーす", definition: "月額定額で車を使えるサービス。税金や保険込みの商品もあります。", category: "car" },
  // 住まい
  { term: "敷金", reading: "しききん", definition: "賃貸入居時の預り金。退去時に修繕費などと相殺して精算されます。", category: "housing" },
  { term: "礼金", reading: "れいきん", definition: "賃貸入居時に貸主へ払う、返還されない謝礼金。", category: "housing" },
  { term: "仲介手数料", reading: "ちゅうかいてすうりょう", definition: "不動産会社へ払う手数料。原則として家賃の0.5か月分＋消費税が上限です。", category: "housing" },
  { term: "原状回復", reading: "げんじょうかいふく", definition: "退去時に部屋を元の状態に戻すこと。通常の使用による損耗は貸主負担が原則です。", category: "housing" },
  { term: "更新料", reading: "こうしんりょう", definition: "賃貸契約の更新時に払う料金。地域や契約により有無・金額が異なります。", category: "housing" },
  { term: "共益費", reading: "きょうえきひ", definition: "共用部分の清掃や電気代などに充てる毎月の費用。家賃とは別に表示されます。", category: "housing" },
  { term: "住宅ローン控除", reading: "じゅうたくろーんこうじょ", definition: "住宅ローンの年末残高に応じて所得税・住民税が控除される制度。", category: "housing" },
  // サブスク・エンタメ
  { term: "サブスクリプション", reading: "さぶすくりぷしょん", definition: "月額・年額の定額料金でサービスを使い続けられる契約方式。自動更新が前提のものが多くあります。", category: "subscription" },
  { term: "無料トライアル", reading: "むりょうとらいある", definition: "一定期間無料で試せる仕組み。期間内に解約しないと有料契約へ自動で移行します。", category: "subscription" },
  { term: "自動更新", reading: "じどうこうしん", definition: "契約期間が終わると自動で次の期間へ更新される仕組み。解約手続きをしない限り料金が発生し続けます。", category: "subscription" },
  // 子育て・教育
  { term: "児童手当", reading: "じどうてあて", definition: "高校生年代までの子どもを養育する世帯に支給される手当。自治体への申請が必要です。", category: "parenting-education" },
  { term: "出産育児一時金", reading: "しゅっさんいくじいちじきん", definition: "出産時に健康保険から支給される一時金。医療機関への直接支払制度も利用できます。", category: "parenting-education" },
  { term: "育児休業給付金", reading: "いくじきゅうぎょうきゅうふきん", definition: "育児休業中の収入を補う雇用保険の給付。", category: "parenting-education" },
  { term: "子ども医療費助成", reading: "こどもいりょうひじょせい", definition: "子どもの医療費を自治体が助成する制度。対象年齢や自己負担は自治体で異なります。", category: "parenting-education" },
  { term: "幼児教育・保育の無償化", reading: "ようじきょういくほいくのむしょうか", definition: "3〜5歳児の幼稚園・保育所などの利用料が原則無償になる制度。", category: "parenting-education" },
  // ペット
  { term: "ペット保険", reading: "ぺっとほけん", definition: "犬・猫の診療費の一部が補償される任意加入の保険。補償割合・免責・上限の比較が重要です。", category: "pet" },
  { term: "窓口精算", reading: "まどぐちせいさん", definition: "対応する動物病院の窓口で、自己負担分だけを払って済ませられるペット保険の方式。", category: "pet" },
  { term: "狂犬病予防接種", reading: "きょうけんびょうよぼうせっしゅ", definition: "生後91日以上の犬に年1回の接種が義務づけられた予防接種。", category: "pet" },
  { term: "マイクロチップ", reading: "まいくろちっぷ", definition: "犬・猫の個体識別のためのチップ。販売される犬猫への装着が義務化されています。", category: "pet" },
  { term: "同行避難", reading: "どうこうひなん", definition: "災害時にペットと一緒に避難所へ避難すること。避難所ごとに受け入れ条件が異なります。", category: "pet" },
];
