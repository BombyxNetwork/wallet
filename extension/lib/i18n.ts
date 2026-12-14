import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

export const languages = {
  en: "English",
  zh: "简体中文",
  "zh-TW": "繁體中文",
  ja: "日本語",
  ko: "한국어",
  es: "Español",
  pt: "Português",
  fr: "Français",
};
const rows =
  `create|Create wallet|创建钱包|建立錢包|ウォレット作成|지갑 생성|Crear cartera|Criar carteira|Créer un portefeuille
import|Import wallet|导入钱包|匯入錢包|ウォレットを復元|지갑 가져오기|Importar cartera|Importar carteira|Importer un portefeuille
phrase|24 recovery words|24 个助记词|24 個助記詞|24語の復元フレーズ|복구 단어 24개|24 palabras de recuperación|24 palavras de recuperação|24 mots de récupération
safety|Write them down in order. Never share them.|按顺序抄写，切勿分享。|依序抄寫，切勿分享。|順番に記録し、他人に教えないでください。|순서대로 기록하고 공유하지 마세요.|Anótalas en orden. Nunca las compartas.|Anote em ordem. Nunca compartilhe.|Notez-les dans l’ordre. Ne les partagez jamais.
saved|I saved my recovery words|我已备份助记词|我已備份助記詞|記録しました|백업했습니다|Ya las guardé|Já guardei|Je les ai sauvegardés
password|Password|密码|密碼|パスワード|비밀번호|Contraseña|Senha|Mot de passe
repeat|Repeat password|确认密码|確認密碼|パスワードを再入力|비밀번호 확인|Repetir contraseña|Repetir senha|Confirmer le mot de passe
weak|Use at least 12 characters and match both passwords.|密码至少 12 位且两次一致。|密碼至少 12 位且兩次相同。|同じパスワードを12文字以上で入力してください。|동일한 비밀번호를 12자 이상 입력하세요.|Usa al menos 12 caracteres iguales en ambos campos.|Use pelo menos 12 caracteres iguais nos dois campos.|Saisissez le même mot de passe de 12 caractères minimum.
invalid|Check the recovery words.|请检查助记词。|請檢查助記詞。|復元フレーズを確認してください。|복구 단어를 확인하세요.|Revisa las palabras.|Confira as palavras.|Vérifiez les mots.
unlock|Unlock|解锁|解鎖|ロック解除|잠금 해제|Desbloquear|Desbloquear|Déverrouiller
wrong|Unable to unlock this wallet.|无法解锁钱包。|無法解鎖錢包。|解除できません。|잠금을 해제할 수 없습니다.|No se pudo desbloquear.|Falha ao desbloquear.|Déverrouillage impossible.
lock|Lock|锁定|鎖定|ロック|잠금|Bloquear|Bloquear|Verrouiller
home|Home|首页|首頁|ホーム|홈|Inicio|Início|Accueil
account|Account 1|账户 1|帳戶 1|アカウント 1|계정 1|Cuenta 1|Conta 1|Compte 1
balance|Total balance|总余额|總餘額|合計残高|총 잔액|Saldo total|Saldo total|Solde total
available|Available|可用|可用|利用可能|사용 가능|Disponible|Disponível|Disponible
pending|Pending|待确认|待確認|保留中|대기 중|Pendiente|Pendente|En attente
send|Send|发送|傳送|送金|보내기|Enviar|Enviar|Envoyer
receive|Receive|接收|接收|受取|받기|Recibir|Receber|Recevoir
history|History|历史|紀錄|履歴|기록|Historial|Histórico|Historique
assets|Assets|资产|資產|資産|자산|Activos|Ativos|Actifs
settings|Settings|设置|設定|設定|설정|Ajustes|Ajustes|Réglages
copy|Copy address|复制地址|複製地址|アドレスをコピー|주소 복사|Copiar dirección|Copiar endereço|Copier l’adresse
copied|Copied|已复制|已複製|コピー済み|복사됨|Copiado|Copiado|Copié
to|Recipient|收款地址|收款地址|送金先|받는 주소|Destinatario|Destinatário|Destinataire
amount|Amount|金额|金額|金額|금액|Importe|Valor|Montant
fee|Network fee|手续费|手續費|手数料|수수료|Comisión|Taxa|Frais
review|Review payment|核对转账|核對轉帳|送金内容|결제 검토|Revisar pago|Revisar envio|Vérifier le paiement
confirm|Confirm and send|确认发送|確認傳送|確認して送金|확인 후 전송|Confirmar y enviar|Confirmar e enviar|Confirmer et envoyer
network|Network|网络|網路|ネットワーク|네트워크|Red|Rede|Réseau
custom|Custom RPC|自定义 RPC|自訂 RPC|カスタム RPC|사용자 RPC|RPC personalizado|RPC personalizado|RPC personnalisé
explorer|Explorer|区块浏览器|區塊瀏覽器|エクスプローラー|탐색기|Explorador|Explorador|Explorateur
save|Save|保存|儲存|保存|저장|Guardar|Salvar|Enregistrer
export|Show recovery words|导出助记词|匯出助記詞|復元フレーズを表示|복구 단어 보기|Ver palabras de recuperación|Exibir palavras|Afficher les mots de récupération
language|Language|语言|語言|言語|언어|Idioma|Idioma|Langue
none|No transactions yet|暂无交易|尚無交易|取引なし|거래 없음|Sin transacciones|Sem transações|Aucune transaction
more|Load more|加载更多|載入更多|さらに読み込む|더 보기|Ver más|Ver mais|Voir plus
reject|Reject|拒绝|拒絕|拒否|거절|Rechazar|Rejeitar|Refuser
connect|Share address|共享地址|分享地址|アドレスを共有|주소 공유|Compartir dirección|Compartilhar endereço|Partager l’adresse
signMessage|Sign message|签署消息|簽署訊息|メッセージに署名|메시지 서명|Firmar mensaje|Assinar mensagem|Signer le message
signTransaction|Sign transaction|签署交易|簽署交易|取引に署名|거래 서명|Firmar transacción|Assinar transação|Signer la transaction
error|Request failed. Check your input and connection.|请求失败，请检查输入和连接。|請求失敗，請檢查輸入和連線。|入力と接続を確認してください。|입력 및 연결을 확인하세요.|Revisa los datos y la conexión.|Confira os dados e a conexão.|Vérifiez la saisie et la connexion.
funds|Not enough available BOMX|可用 BOMX 不足|可用 BOMX 不足|残高不足|잔액 부족|Saldo insuficiente|Saldo insuficiente|Solde insuffisant
retry|Retry|重试|重試|再試行|다시 시도|Reintentar|Tentar novamente|Réessayer
cancel|Cancel|取消|取消|キャンセル|취소|Cancelar|Cancelar|Annuler
done|Done|完成|完成|完了|완료|Listo|Concluído|Terminé
check|Check status|查询状态|查詢狀態|状態を確認|상태 확인|Consultar estado|Verificar estado|Vérifier le statut
confirmed|Confirmed|已确认|已確認|確認済み|확인됨|Confirmada|Confirmada|Confirmée
unknown|Submission uncertain. Check before sending again.|提交状态未知，请核实后再发送。|提交狀態不明，請先核實。|送金前に状態を確認してください。|다시 보내기 전에 상태를 확인하세요.|Estado incierto. Verifica antes de reenviar.|Confira o estado antes de reenviar.|Vérifiez le statut avant tout nouvel envoi.
access|Choose a trusted RPC that accepts signed transactions.|请选择支持提交签名交易的可信 RPC。|請選擇可提交簽署交易的可信 RPC。|送金可能な信頼済み RPC を選択してください。|서명된 거래를 받는 신뢰할 수 있는 RPC를 선택하세요.|Elige un RPC de confianza que acepte envíos.|Escolha um RPC confiável que aceite envios.|Choisissez un RPC de confiance acceptant les envois.
dark|Dark mode|深色模式|深色模式|ダークモード|다크 모드|Modo oscuro|Modo escuro|Mode sombre
light|Light mode|浅色模式|淺色模式|ライトモード|라이트 모드|Modo claro|Modo claro|Mode clair
hide|Hide balance|隐藏余额|隱藏餘額|残高を隠す|잔액 숨기기|Ocultar saldo|Ocultar saldo|Masquer le solde
show|Show balance|显示余额|顯示餘額|残高を表示|잔액 표시|Mostrar saldo|Mostrar saldo|Afficher le solde
from|From|发送账户|傳送帳戶|送信元|보내는 계정|Desde|De|De
total|Total debit|合计扣款|合計扣款|合計引落額|총 출금액|Débito total|Débito total|Débit total
txid|Transaction ID|交易 ID|交易 ID|取引 ID|거래 ID|ID de transacción|ID da transação|ID de transaction
message|Message|消息|訊息|メッセージ|메시지|Mensaje|Mensagem|Message
sent|Sent|已发送|已傳送|送金|보냄|Enviado|Enviado|Envoyé
received|Received|已接收|已接收|入金|받음|Recibido|Recebido|Reçu
shareInfo|This site can read your address. Each signature still needs your approval.|此网站可以读取你的地址，每次签名仍需你确认。|此網站可讀取你的地址，每次簽名仍需你確認。|このサイトにアドレスを共有します。署名には毎回承認が必要です。|이 사이트가 주소를 볼 수 있습니다. 서명할 때마다 승인이 필요합니다.|Este sitio puede ver tu dirección. Cada firma requiere tu aprobación.|Este site pode ver seu endereço. Cada assinatura requer sua aprovação.|Ce site peut lire votre adresse. Chaque signature nécessite votre accord.
continue|Continue|继续|繼續|次へ|계속|Continuar|Continuar|Continuer
setPassword|Set a password|设置密码|設定密碼|パスワードを設定|비밀번호 설정|Crear contraseña|Definir senha|Créer un mot de passe
minLength|At least 12 characters|至少 12 个字符|至少 12 個字元|12文字以上|12자 이상|Al menos 12 caracteres|Pelo menos 12 caracteres|12 caractères minimum
expired|Request expired|请求已过期|請求已過期|期限切れ|요청 만료|Solicitud caducada|Solicitação expirada|Demande expirée`
    .split("\n")
    .map((s) => s.split("|"));
export const resources = Object.fromEntries(
  Object.keys(languages).map((lang, i) => [
    lang,
    { translation: Object.fromEntries(rows.map((r) => [r[0], r[i + 1]])) },
  ]),
);
void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    supportedLngs: Object.keys(languages),
    fallbackLng: "en",
    detection: { order: ["localStorage"], caches: ["localStorage"] },
    interpolation: { escapeValue: false },
  });
export default i18n;
