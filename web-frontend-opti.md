# Web Frontend Optimization Notes

## 目标

在不改动业务逻辑的前提下，针对前端首屏、后台页面卡顿、以及 Docker 构建阶段前端 OOM 问题进行优化，并完成上线。

---

## 一、本次前端性能优化改动点

### 1. 公告弹窗改为按需加载

文件：

- [frontend/src/App.vue](/root/llm-gateway/sub2api/frontend/src/App.vue:1)

改动：

- `AnnouncementPopup` 改为 `defineAsyncComponent`
- 只有 `announcementStore.currentPopup` 存在时才挂载

目的：

- 避免把公告弹窗相关代码放进首屏执行路径
- 降低首包体积和初始化开销

---

### 2. Markdown 渲染库改为懒加载

文件：

- [frontend/src/utils/markdown.ts](/root/llm-gateway/sub2api/frontend/src/utils/markdown.ts:1)
- [frontend/src/components/common/AnnouncementPopup.vue](/root/llm-gateway/sub2api/frontend/src/components/common/AnnouncementPopup.vue:86)
- [frontend/src/components/common/AnnouncementBell.vue](/root/llm-gateway/sub2api/frontend/src/components/common/AnnouncementBell.vue:314)

改动：

- 新增 `renderMarkdownToHtml`
- `marked` 和 `dompurify` 改为动态 `import()`
- 公告详情和公告弹窗在真正打开时才解析 Markdown

目的：

- 避免 `marked + dompurify` 进入主包
- 减少首屏 JS 解析与执行

---

### 3. 新手引导系统改为按条件、按需挂载

文件：

- [frontend/src/composables/useOnboardingTour.ts](/root/llm-gateway/sub2api/frontend/src/composables/useOnboardingTour.ts:1)
- [frontend/src/components/layout/AppLayout.vue](/root/llm-gateway/sub2api/frontend/src/components/layout/AppLayout.vue:1)
- [frontend/src/components/layout/OnboardingManager.vue](/root/llm-gateway/sub2api/frontend/src/components/layout/OnboardingManager.vue:1)

改动：

- `driver.js`、引导步骤、引导样式改成动态加载
- 从 `AppLayout` 中拆出 `OnboardingManager`
- 仅在“管理员 + 非 simple 模式”下挂载引导管理器

目的：

- 普通用户和简易模式不再承担引导系统开销
- 管理端非必要页面不再总是初始化引导逻辑

---

### 4. 路由预取策略收紧

文件：

- [frontend/src/composables/useRoutePrefetch.ts](/root/llm-gateway/sub2api/frontend/src/composables/useRoutePrefetch.ts:1)

改动：

- 加入设备/网络判断：
  - `navigator.connection.saveData`
  - `effectiveType` 为 `slow-2g/2g/3g`
  - `hardwareConcurrency <= 4`
- 弱网或低配设备直接跳过预取
- 正常场景每次只预取 1 个相邻页面

目的：

- 减少后台页面空闲时的网络和主线程占用
- 避免“感觉卡”来自无谓的预加载

---

### 5. 生产构建时关闭重复的 checker

文件：

- [frontend/vite.config.ts](/root/llm-gateway/sub2api/frontend/vite.config.ts:1)

改动：

- `vite-plugin-checker` 只在 `development` 模式启用

目的：

- 避免生产构建时再多跑一层 TS/Vue 检查
- 降低构建 CPU 和内存开销

说明：

- 这不影响业务逻辑，也不影响最终产物行为
- 只是减少构建过程的重复检查

---

## 二、本次构建链路改动点

### 1. Docker 部署目录改为支持本地源码构建

实际部署目录：

- `/root/llm-gateway/sub2api-deploy`

实际运行的 compose 文件：

- `/root/llm-gateway/sub2api-deploy/docker-compose.yml`

原本：

- `sub2api` 只使用官方镜像 `weishaw/sub2api:latest`

修改后：

```yaml
sub2api:
  image: weishaw/sub2api:latest
  build:
    context: ../sub2api
    dockerfile: Dockerfile
```

目的：

- 允许直接用本机 `/root/llm-gateway/sub2api` 当前源码构建镜像
- 让本次前端优化代码可以通过 Docker 部署生效

---

### 2. 修复 Docker 前端构建 OOM

文件：

- [Dockerfile](/root/llm-gateway/sub2api/Dockerfile:1)

改动：

- 增加：

```dockerfile
ARG NODE_OPTIONS=--max-old-space-size=4096
```

- 在 `frontend-builder` 阶段显式声明并注入：

```dockerfile
ARG NODE_OPTIONS
ENV NODE_OPTIONS=${NODE_OPTIONS}
```

目的：

- 解决 `pnpm run build` 时 Node 默认堆过小导致的：
  `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`

说明：

- 这只是构建层面的内存参数调整
- 不影响运行期业务逻辑

---

## 三、项目实际部署/启动方式

### 1. 当前线上不是前后端分离部署

这个项目当前部署方式是：

- 前端先构建到 `backend/internal/web/dist`
- 后端再用 `-tags embed` 把前端静态资源嵌入 Go 二进制
- 最终由 `sub2api` 一个服务统一提供前后端

相关文件：

- [Dockerfile](/root/llm-gateway/sub2api/Dockerfile:1)
- [backend/internal/web/embed_on.go](/root/llm-gateway/sub2api/backend/internal/web/embed_on.go:1)
- [backend/internal/web/embed_off.go](/root/llm-gateway/sub2api/backend/internal/web/embed_off.go:1)

结论：

- 只改前端代码，仍然需要重新构建 `sub2api`
- 不能只单独“启动前端”就让线上生效

---

### 2. 当前实际运行的 compose 来源

运行中容器标签显示：

- 工作目录：`/root/llm-gateway/sub2api-deploy`
- 配置文件：`docker-compose.yml`

但该文件内容实际是“local 目录版”，即本地目录存储版本。

相关目录：

- `/root/llm-gateway/sub2api-deploy/data`
- `/root/llm-gateway/sub2api-deploy/postgres_data`
- `/root/llm-gateway/sub2api-deploy/redis_data`

---

## 四、本次实际上线方式

### 目标

只让新的前端优化生效，只重建/重启 `sub2api`，不重启 PostgreSQL 和 Redis。

---

### 实际执行步骤

#### 1. 构建 `sub2api`

在部署目录执行：

```bash
cd /root/llm-gateway/sub2api-deploy
docker-compose build sub2api
```

说明：

- 会使用 `/root/llm-gateway/sub2api` 当前源码构建镜像
- 前端会先 build
- 然后嵌入后端

---

#### 2. 只重启 `sub2api`

```bash
docker-compose up -d sub2api
```

理论目标：

- 只更新 `sub2api`
- 不重启 `sub2api-postgres`
- 不重启 `sub2api-redis`

---

### 本次上线过程中遇到的问题

#### 问题 1：服务器是旧版 `docker-compose`

现象：

- `docker compose` 不可用
- 只能使用 `docker-compose`

---

#### 问题 2：旧版 `docker-compose` 重建容器时报错

报错：

```text
KeyError: 'ContainerConfig'
```

原因：

- 旧版 `docker-compose 1.29.2` 在重建已有旧容器时存在兼容性问题

处理方式：

先删除旧的已退出 `sub2api` 容器，再重新拉起服务。

查看旧容器：

```bash
docker ps -a --format '{{.ID}}\t{{.Names}}\t{{.Status}}' | rg 'sub2api'
```

删除旧的已退出容器：

```bash
docker rm 75cd4a701959
```

再重新启动：

```bash
docker-compose up -d sub2api
```

---

## 五、本次上线后的验证结果

### 1. 容器状态

```bash
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Status}}'
```

结果确认：

- `sub2api`：已启动且健康
- `sub2api-postgres`：保持运行，未重启
- `sub2api-redis`：保持运行，未重启

---

### 2. 健康检查

```bash
curl -sS http://127.0.0.1:18080/health
```

结果：

```json
{"status":"ok"}
```

---

### 3. 日志确认

```bash
docker logs --tail 50 sub2api
```

确认点：

- 前端静态资源可以正常返回
- API 正常返回
- 服务健康

---

## 六、后续更新的推荐命令

### 以后如果继续修改前端或后端源码

推荐固定使用：

```bash
cd /root/llm-gateway/sub2api-deploy
docker-compose build sub2api
docker-compose up -d sub2api
```

作用：

- 只构建 `sub2api`
- 只重启 `sub2api`
- 不动数据库和 Redis

---

## 七、后续可继续优化的方向

本次没有改业务逻辑，后续仍可继续只做前端性能层优化，优先级建议：

1. `AccountsView` 这类大表格页面继续拆热点渲染路径
2. 管理端图表类页面减少初次挂载和重绘压力
3. 继续收缩大 chunk，尤其：
   - `AccountsView`
   - `vendor-ui`
   - `vendor-misc`

当前构建日志里仍可见较大 chunk：

- `AccountsView-BPzEy2jD.js` 约 `539.75 kB`
- `vendor-ui-DWY1JfII.js` 约 `430.32 kB`

这说明前端还有进一步做代码拆分和按需加载的空间。
