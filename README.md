# ![Pyramid Monitor for Orca](docs/readme/cover.svg)

**日本語** · [简体中文](README.zh-CN.md) · [English](README.en.md) · [![Sidebar](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml) · 0.2.0 · Orca 1.4.323+ · [Apache-2.0](LICENSE)

**Pyramid Monitor for Orcaは、作業中のプロジェクトの進捗を表示するサイドバーです。** Orcaの中でタスクが止まっている理由やテスト結果、AIの利用量を確認し、週報をMarkdownでコピーできます。

[画面例](#4つの画面) · [プレビュー](#ローカルで試す) · [インストール](#orcaにインストールする) · [システム構成](#システム構成) · [接続の確認](#表示されないときは)

## 4つの画面

画面は中国語（簡体字）で表示されます。以下はサンプルデータを使ったプレビューです。画像を選ぶと拡大できます。

<p align="center">
<a href="docs/readme/monitor.png"><img src="docs/readme/monitor.png" width="24%" alt="進捗。CHECK-203 の前に API-202 の完了が必要"></a> <a href="docs/readme/quality.png"><img src="docs/readme/quality.png" width="24%" alt="品質。変更行のカバレッジは 88% で基準の 90% に届いていない"></a> <a href="docs/readme/performance.png"><img src="docs/readme/performance.png" width="24%" alt="利用量。実測 150 トークンのうち 25 は用途が不明"></a> <a href="docs/readme/report.png"><img src="docs/readme/report.png" width="24%" alt="週報。対象の週に引き渡したタスクは 2 件"></a>
</p>

| タブ | この例からわかること |
| --- | --- |
| 监控 · 進捗 | `CHECK-203` に着手するには、先に `API-202` を完了する必要があります。 |
| 质量 · 品質 | 変更した50行のうちテストが通ったのは44行です。カバレッジは88% で、基準の90% に届いていません。 |
| 效能 · 利用量 | 実測150トークンのうち、Pyramidの作業に使ったのは125です。残りの25は用途が不明で、推計値は別に表示されます。 |
| 周报 · 週報 | 指定した週に引き渡したタスクは2件です。週の開始日とタイムゾーンを選んで集計できます。 |

<a name="preview-with-synthetic-data"></a>
## ローカルで試す

Git、Node.js 22.14以上、npmを用意します。プレビューはChromiumで動くので、OrcaやMonitorを導入する前に試せます。

```sh
git clone https://github.com/KMerdan/pyramid-monitor-orca.git
cd pyramid-monitor-orca
npm ci --ignore-scripts
npm run build
npx --no-install playwright install chromium
npm run preview -- --light
```

紫色の帯がサンプルデータの目印です。ダークモードは `npm run preview` で開きます。終了するにはウィンドウを閉じてください。

<a name="connect-a-workspace"></a>
## Orcaにインストールする

macOSまたはLinuxで、Orca 1.4.323以上とOrca CLIを使います。

1. [Pyramid Monitor](https://github.com/KMerdan/pyramid-monitor) でローカルのGitワークツリーを登録し、Orcaと同じマシン、同じユーザーで `monitord` を起動します。
2. Monitor側で `bin/monitor snapshot -worktree "$id"` を実行します。`id` は登録時のIDです。`current` が返れば、Monitorは最新の状態を取得できています。
3. このリポジトリに戻り、先ほどビルドした `dist/` の内容と権限を確認します。

```sh
orca plugin validate ./dist
orca plugin inspect ./dist
```

信頼できる内容であれば、次のコマンドを実行します。Orcaが承認を求めた場合は、対象と権限を確認してから画面の案内に従ってください。

```sh
orca plugin install ./dist
```

Orcaで登録済みのワークツリーを開き、サイドバーで **Pyramid Monitor** を選びます。表示された計画IDと取得時刻を確認してください。

## システム構成

![Orca から作業ディレクトリを取得し、ローカルの Monitor に問い合わせて、4つの画面に表示します。](docs/readme/architecture.svg)

- **Orca** から現在のワークスペースを `workspace:read` で取得します。これがOrcaに求める唯一の権限です。
- **Node.jsワーカー** はローカルで動きます。ディレクトリ情報とMonitorの経路ファイルを照合し、Unixソケット経由で対象の更新を受け取ります。
- **サイドバー** は閲覧専用です。ワークスペースを切り替えると、以前の表示が消えます。サイドバーを閉じても、Monitorの収集は続きます。

## 表示されないときは

| 表示 | 確認すること |
| --- | --- |
| 工作树尚未注册 | 開いているディレクトリが登録先と同じか、親ディレクトリを読めるか確認します。 |
| Monitor未连接 | サービスの起動状況とアクセス権を確認します。接続が戻ると自動で再取得します。 |
| 历史快照 | 前回の値です。取得時刻を確認し、更新を待ちます。 |

利用量を表示するにはMonitorで[セッション履歴](https://github.com/KMerdan/pyramid-monitor/tree/main/adapter/history)を有効にします。テストや受け入れの判定は [Pyramid Task](https://github.com/KMerdan/pyramid-task) で行います。

[各画面の読み方](docs/panels.md) · [接続と権限](docs/local-connection.md) · [開発と移行](DEVELOPMENT.md) · [Orca実機での検証状況](https://github.com/KMerdan/pyramid-monitor-orca/issues/7) · [図版のライセンス](plugin/NOTICE)
