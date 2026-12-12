import { useState } from 'react';
import {
  Check,
  Copy,
  HelpCircle,
  Share2,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { isStandalonePwa } from '../utils/storagePersistence';

interface GuideModalProps {
  onClose: () => void;
  onOpenBackup: () => void;
}

type GuideTab = 'install' | 'share' | 'privacy';

export function GuideModal({ onClose, onOpenBackup }: GuideModalProps) {
  const [tab, setTab] = useState<GuideTab>('install');
  const [copied, setCopied] = useState(false);
  const standalone = isStandalonePwa();

  const shareBaseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?shareUrl=`
      : 'https://coquelicots-ig.github.io/Oshinagaki-Holder/?shareUrl=';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareBaseUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">使い方・プライバシー</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 px-3 pt-2">
          {(
            [
              ['install', 'アプリ化', Smartphone],
              ['share', '共有連携', Share2],
              ['privacy', '安心・規約', ShieldCheck],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center justify-center gap-1 border-b-2 pb-2 text-xs font-bold transition ${
                tab === id
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs leading-relaxed text-slate-700">
          {tab === 'install' && (
            <>
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3">
                <p className="font-bold text-indigo-950">
                  {standalone
                    ? 'ホーム画面アプリとして起動中です'
                    : 'ホーム画面に追加すると、オフラインでも安定して使えます'}
                </p>
                <p className="mt-1 text-indigo-900/80">
                  ストア登録不要の無料PWAです。ホーム画面に追加すると全画面表示になり、会場の電波が弱い環境でもスムーズに開けます。
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <h3 className="font-bold text-slate-900">Android（Chrome）の手順</h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                  <li>右上のメニュー（⋮）をタップ</li>
                  <li>「アプリをインストール」または「ホーム画面に追加」を選択</li>
                  <li>インストール後は、X・Bluesky等の「共有」から直接お品書きを送れるようになります</li>
                </ol>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <h3 className="font-bold text-slate-900">iPhone / iPad（Safari）の手順</h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                  <li>画面下の共有ボタン（□↑）をタップ</li>
                  <li>「ホーム画面に追加」を選んで追加</li>
                  <li>※Safariのキャッシュ整理対策として、ホーム画面から起動し、イベント前後にZIPバックアップを取ることをおすすめします</li>
                </ol>
              </div>
            </>
          )}

          {tab === 'share' && (
            <>
              <div className="rounded-xl border border-slate-200 p-3">
                <h3 className="font-bold text-slate-900">Android：共有シートから2タップ登録</h3>
                <p className="mt-1 text-slate-600">
                  Chromeから「アプリをインストール」しておくと、X・Bluesky・ギャラリーなどの「共有」メニューに
                  <strong>「お品書きホルダー」</strong>が表示されます。画像やポストURLを送ると、画像と配置情報を自動取得してクイック取り込み画面が開きます。
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <h3 className="font-bold text-slate-900">
                  iPhone / iPad：標準「ショートカット」で共有連携
                </h3>
                <p className="mt-1 text-slate-600">
                  iOSはWebアプリの共有シート非対応ですが、Apple標準の「ショートカット」アプリを1つ作ると、X・Blueskyの共有ボタンから画像付きで取り込めます。
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-slate-700">
                  <li>「ショートカット」アプリで新規作成し、設定で「共有シートに表示」をON（URLを受け取る）</li>
                  <li>「URLをエンコード」アクションを追加（入力：ショートカットの入力）</li>
                  <li>
                    「URLを開く」アクションを追加し、下のURLの末尾にエンコード結果をつなげる
                  </li>
                </ol>
                <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-slate-100 p-2">
                  <code className="flex-1 truncate font-mono text-[11px] text-slate-800">
                    {shareBaseUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="flex shrink-0 items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-bold text-white hover:bg-slate-700"
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copied ? 'コピー済' : 'コピー'}</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'privacy' && (
            <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <h3 className="font-bold text-emerald-950">データはすべて端末内完結</h3>
                <p className="mt-1 text-emerald-900/80">
                  登録したサークル情報・お品書き画像・金額メモは、すべてお使いの端末（ブラウザ内IndexedDB）にのみ保存されます。開発者のサーバーへ送信・収集されることは一切ありません。
                  <br />
                  ※X・BlueskyポストURLの自動取得実行時のみ、入力・共有されたURLを外部の公開API（X: api.fxtwitter.com / Bluesky: public.api.bsky.app）へ送信します。
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div>
                  <h4 className="font-bold text-slate-900">データのバックアップについて</h4>
                  <p className="mt-0.5 text-slate-600">
                    端末のストレージ不足やブラウザのデータ削除により保存内容が消える可能性があります。イベント前日や機種変更前に「取込/保存 → 保存/削除」から画像込みZIPバックアップを保存してください。
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-slate-900">著作権・免責事項</h4>
                  <p className="mt-0.5 text-slate-600">
                    本アプリは非公式の個人開発ツールであり、コミックマーケット・COMITIA等の各イベント主催者様・X社・Blueskyとは一切関係ありません。保存したお品書き画像の著作権は各サークル・作家様に帰属するため、私的利用の範囲でご利用ください。
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-slate-900">このアプリのコンセプト</h4>
                  <p className="mt-0.5 text-slate-600">
                    「地図は紙やカタログ、お品書きはスマホで最短1タップ」という当日運用に特化しています。地図機能はあえて持たず、お品書き閲覧と回収管理を軽快にすることに絞っています。
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-slate-900">URL一括(β)機能について</h4>
                  <p className="mt-0.5 text-slate-600">
                    「URL一括(β)」タブでのX・Bluesky投稿の自動取得は、外部の公開読み取りAPIを利用する実験的機能です（負荷対策のため1回あたり最大20件）。外部側の仕様変更や制限で取得できない場合は、手動登録をご利用ください。
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-slate-900">利用オープンソースライブラリ</h4>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    React / Vite / Tailwind CSS / Dexie.js / JSZip / Lucide Icons（MIT / Apache-2.0）
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBackup();
                }}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-700"
              >
                バックアップ・データ管理を開く
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
