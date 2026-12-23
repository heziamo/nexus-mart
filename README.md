# 云汀商城

云汀是一套按微服务拆分的日用器物商店。用户可以浏览商品、登录、加入购物车并提交订单。网关负责路由、限流和在线人数统计；用户、商品、购物车、库存、订单、支付各自使用独立数据库。

## 本地运行

需要 Node.js 22、PostgreSQL 16 和 Redis 7。

```bash
# 创建数据库用户和 6 个业务库后：
cd services && npm install
cd ../apps/web && npm install
cd ../..
./scripts/dev-services.sh
cd apps/web
GATEWAY_URL=http://127.0.0.1:8787 npm run dev -- -H 127.0.0.1 -p 43177
```

浏览器打开 `http://127.0.0.1:43177`。演示账号 `linxia`，密码 `Yunting#2026`。

分布式容器部署：

```bash
docker compose up --build
```

前台映射在 `43177`，网关在 `8787`。

## 性能测试

服务启动后：

```bash
node scripts/loadtest.mjs
```

脚本会分别压测浏览、登录、下单，并做目录接口的阶梯加压和在线会话探测。`6777` 是本次作业的负载目标，报告里只记录实测值。

## 文档

- [需求分析](docs/01-需求分析.md)
- [总体设计与方案评估](docs/02-总体设计与方案评估.md)
- [详细设计](docs/03-详细设计.md)
- [实现与难点](docs/04-实现与难点.md)
- [部署文档](docs/05-部署文档.md)
- [性能测试报告](docs/06-性能测试报告.md)
