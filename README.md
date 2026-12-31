# ![Pyramid Monitor for Orca](docs/readme/cover.svg)

**日本語** · [简体中文](README.zh-CN.md) · [English](README.en.md) · [![Sidebar](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml) · 0.2.0 · Orca 1.4.323+ · [Apache-2.0](LICENSE)

**Pyramid Monitor for Orcaは、作業中のプロジェクトの進捗を表示するサイドバーです。** Orcaの中でタスクが止まっている理由やテスト結果、AIの利用量を確認し、週報をMarkdownでコピーできます。

[画面例](#4つの画面) · [プレビュー](#ローカルで試す) · [インストール](#orcaにインストールする) · [システム構成](#システム構成) · [接続の確認](#表示されないときは)

## 4つの画面

初期表示は日本語です。サイドバー上部の **EN** で英語に切り替え、**日本語** で元に戻せます。タスク名など、プロジェクトに記録した内容は原文のまま表示されます。コピーした週報は Monitor CLI と同じ英語の Markdown 形式です。

以下はサンプルデータを使ったプレビューです。画像を選ぶと拡大できます。

<p align="center">
<a href="docs/readme/monitor.png"><img src="docs/readme/monitor.png" width="24%" alt="概要。CHECK-203 の前に API-202 の完了が必要"></a> <a href="docs/readme/quality.png"><img src="docs/readme/quality.png" width="24%" alt="品質。変更行のカバレッジは 88% で基準の 90% に届いていない"></a> <a href="docs/readme/performance.png"><img src="docs/readme/performance.png" width="24%" alt="効率。実測 150 トークンのうち 25 トークンは未分類"></a> <a href="docs/readme/report.png"><img src="docs/readme/report.png" width="24%" alt="週報。対象の週に引き渡したタスクは 2 件"></a>
</p>

| タブ | この例からわかること |
| --- | --- |
| 概要 | `CHECK-203` に着手するには、先に `API-202` を完了する必要があります。 |
| 品質 | 変更した 50 行のうち 44 行をテストでカバーしています。カバレッジは 88% で、基準の 90% に届いていません。 |
| 効率 | 実測 150 トークンのうち、現在の Pyramid 計画に対応するのは 125 トークンです。残りの 25 トークンは未分類です。推定値は別に表示されます。 |
| 週報 | 指定した週に引き渡したタスクは 2 件です。週の開始日とタイムゾーンを選んで集計できます。 |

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

[Orca の Pyramid Monitor](https://orca.dev/plugins/kmerdan/pyramid-monitor-orca)（`kmerdan.pyramid-task`）を開きます。ローカル版を使っている場合は、先に無効にしてください。権限を確認してインストールしたら、下の手順 1 と 2 で接続します。Node.js ワーカーは利用者の権限で動作し、`workspace:read` とローカルのソケットを使います。サービスは別途セットアップしてください。手順 3 以降は自分でビルドする場合のみ必要です。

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
| 未登録の作業ツリー | 開いているディレクトリが登録先と同じか、親ディレクトリを読めるか確認します。 |
| Monitor に未接続 | サービスの起動状況とアクセス権を確認します。接続が戻ると自動で再取得します。 |
| 過去のスナップショット | 前回の値です。取得時刻を確認し、更新を待ちます。 |

トークン使用量が表示されないときは、**効率** タブの **使用量の集計元** で、Monitor がリクエストやワーカーの使用量を取得できているか確認します。[セッション履歴](https://github.com/KMerdan/pyramid-monitor/tree/main/adapter/history)の利用は任意です。

テストや受け入れの判定は [Pyramid Task](https://github.com/KMerdan/pyramid-task) で行います。

[各画面の読み方](docs/panels.md) · [接続と権限](docs/local-connection.md) · [開発と移行](DEVELOPMENT.md) · [Orca実機での検証状況](https://github.com/KMerdan/pyramid-monitor-orca/issues/7) · [図版のライセンス](plugin/NOTICE)
