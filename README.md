# DNSPod 动态 DNS Web 管理工具

腾讯云 DNSPod 动态 DNS Web 管理工具，自动检测公网 IP 变化并更新 DNS 记录。

## 功能特性

- 自动获取公网 IP
- IP 变化自动更新 DNS 记录
- Web 界面查看状态和日志
- 支持环境变量配置（保护敏感信息）
- API 接口支持

## 安装

```bash
npm install
```

## 配置

### 方式一：使用环境变量（推荐）

```bash
export TENCENT_SECRET_ID="your_secret_id"
export TENCENT_SECRET_KEY="your_secret_key"
```

### 方式二：使用配置文件

复制示例配置并修改：

```bash
cp config.example.json config.json
```

编辑 `config.json`：

```json
{
  "secretId": "YOUR_SECRET_ID",
  "secretKey": "YOUR_SECRET_KEY",
  "domain": "example.com",
  "subDomain": "www",
  "recordType": "A",
  "checkInterval": 300,
  "port": 3000
}
```

### 配置说明

| 参数 | 说明 | 示例 |
|------|------|------|
| secretId | 腾讯云 SecretId | AKIDxxx |
| secretKey | 腾讯云 SecretKey | xxx |
| domain | 根域名 | example.com |
| subDomain | 子域名 | www 或 @ |
| recordType | 记录类型 | A / AAAA |
| checkInterval | 检查间隔(秒) | 300 |
| port | 服务端口 | 3000 |

## 启动

```bash
npm start
```

服务启动后访问 http://localhost:3000

## API 接口

| 接口 | 方法 | 说明 |
|------|------|------|
| `/api/status` | GET | 获取状态 |
| `/api/check` | GET | 手动检查并更新 |
| `/api/logs` | GET | 获取日志 |
| `/api/config` | GET | 获取配置 |
| `/api/config` | POST | 更新配置 |

## 腾讯云密钥获取

1. 登录 [腾讯云控制台](https://console.cloud.tencent.com/)
2. 进入访问管理 → [API密钥管理](https://console.cloud.tencent.com/cam/capi)
3. 创建密钥或使用已有密钥
4. 确保密钥有 DNSPod 操作权限

## 注意事项

- `config.json` 包含敏感信息，请勿提交到代码仓库
- 已配置 `.gitignore` 自动忽略敏感文件
- 建议使用环境变量配置密钥，更加安全
