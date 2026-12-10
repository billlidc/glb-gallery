# 小小藏馆 · GLB Gallery

一个用来收藏游戏回忆和猫咪模型的静态网站。页面使用 Google 的 `<model-viewer>` 显示 GLB，支持旋转、缩放和下载。查看器通过 CDN 加载，需要联网。

## 本地预览

在这个目录运行 `python3 -m http.server 8000`，打开 [本地展馆](http://localhost:8000)。也可以打开「上传 GLB」，选择文件后点击「预览并调整初始视角」。

## 从页面发布藏品

先把这套网站文件推送到 GitHub Pages 的发布分支。点击「上传 GLB」，填写仓库、发布分支和藏品信息。GitHub Pages 的默认域名会自动填入仓库名。上传需要一个仅授权此仓库的细粒度 Token，权限为 **Contents → Read and write**。Token 不写入站点文件或浏览器存储。

选完文件后，可以先打开预览，旋转和缩放到想要的初始视角。上传时，页面会在同一个 GitHub 提交里写入模型和 `published-models.json`。部署完成后，访客能看到模型和保存的初始视角。

## 用 Git 发布较大的模型

如果网页上传提示请求过大，先同步仓库，再用本地脚本把模型和藏品记录加入项目。

```bash
git pull --ff-only
python3 add-model.py "/路径/模型.glb" --title "藏品名称"
git add published-models.json models/uploads/
git commit -m "Add gallery model"
git push
```

脚本需要 Python 3.11 或更新版本。可以用 `--category` 设置分类，用 `--orbit` 设置初始视角。GitHub 普通 Git 文件上限为 100 MiB。

## 手动添加和调整藏品

1. 把 Meshy 导出的 `.glb` 放进 `models/`，有封面图的话也放进这里。
2. 打开 `collection.js`，在列表中添加一条记录，填写 `title`、`category`、`description` 和 `model`，例如 `{ title: "我的猫", category: "猫咪", description: "", model: "./models/my-cat.glb" }`。没有封面时可以省略 `poster`。用 `orbit` 设置方位角、极角和距离（例如 `25deg 70deg 110%`），也可以填写 `target` 和 `fieldOfView`。通过页面上传的模型在 `published-models.json` 中可调整相同字段。想让自己的作品首先展示，就把它放在列表开头。
3. 在本地刷新确认，再把改动推到发布分支。

## 发布到 GitHub Pages

把整个目录的内容放到 GitHub 仓库的 `main` 分支。打开仓库的 **Settings → Pages**，选择 **Deploy from a branch → main → / (root)**，保存后等待出现站点链接。项目使用相对路径，可部署到 `https://你的用户名.github.io/仓库名/`。公开站点上的 GLB 文件可以被访客下载。

发布步骤见 [GitHub Pages 官方文档](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。
