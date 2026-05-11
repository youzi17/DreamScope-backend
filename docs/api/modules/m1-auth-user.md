# M1: 认证与用户模块

> 版本：v1.0 | 状态：待审查

---

## 1. 模块职责

**auth 模块**：处理用户注册、登录、Token 签发与刷新。不直接操作数据库，通过 UserModule 间接访问用户数据。

**user 模块**：用户实体的唯一写入方，负责用户信息的 CRUD 和密码处理。

---

## 2. 关键设计决策

### 2.1 登录标识：手机号 vs 用户名

文档要求用**手机号**作为登录标识（`users.phone` 字段，唯一索引）。

**为什么选手机号**：
- 手机号是国内用户最熟悉的登录方式，注册摩擦最小
- 手机号天然唯一，不存在"用户名被占用"的问题
- 后续可扩展短信验证码登录

当前实现用 username + email，需要对齐到手机号。

### 2.2 双 Token 认证（access + refresh）

**为什么不用单 Token**：
- access_token 有效期短（15min），减少 token 泄露的风险窗口
- refresh_token 有效期长（7d），存在服务端（PostgreSQL），可主动吊销
- 用户无感刷新：前端 access_token 过期时自动用 refresh_token 换新，不需要重新登录

> 当前阶段 refresh_token 存 PostgreSQL（`refresh_tokens` 表），Redis 在 Stage 7 引入后可迁移到 Redis 提升性能。

### 2.3 AuthService 不直接操作数据库

AuthService 只负责认证逻辑（密码比对、token 签发），通过 UserService 访问用户数据。

**为什么**：单一职责。UserService 可被其他模块复用，AuthService 不持有 Repository 依赖。

### 2.4 密码哈希：bcrypt salt rounds = 10

salt rounds 每增加 1，计算时间翻倍。10 是安全性（防暴力破解）和性能（注册/登录响应时间）的平衡点。

---

## 3. 文件地图

```
src/modules/auth/
├── auth.module.ts            # 模块声明，注册 JwtModule、PassportModule、UserModule
├── auth.controller.ts        # POST /auth/register, /auth/login, /auth/refresh
├── auth.service.ts           # 注册/登录业务逻辑，Token 签发与刷新
├── strategies/
│   └── jwt.strategy.ts       # Passport JWT 策略，验证 Bearer Token
└── dto/
    ├── auth.dto.ts            # RegisterDto（手机号+密码）、LoginDto（手机号+密码）
    └── token-response.dto.ts  # 登录/注册响应：{ accessToken, refreshToken, user }

src/modules/user/
├── user.module.ts             # 模块声明，exports UserService 供 AuthModule 使用
├── user.controller.ts         # GET /users/me, PATCH /users/me
├── user.service.ts            # 用户 CRUD、密码哈希、手机号查找
└── entities/
    └── user.entity.ts         # users 表：id, phone, password_hash, nickname, avatar

src/common/
├── decorators/
│   └── current-user.decorator.ts  # @CurrentUser() 从 request.user 提取当前用户
└── guards/
    └── jwt-auth.guard.ts           # @UseGuards(JwtAuthGuard) 触发 JWT 验证
```

---

## 4. 对外接口（其他模块如何使用）

### UserModule 导出 UserService

其他模块需要查询用户时，在 `imports` 中引入 `UserModule`，注入 `UserService`：

```
const user = await this.userService.findById(userId);
```

### 公共守卫和装饰器

所有需要鉴权的接口使用：
- `@UseGuards(JwtAuthGuard)` — 触发 JWT 验证
- `@CurrentUser()` — 获取当前用户 `{ userId, phone }`
- `@CurrentUser('userId')` — 只取 userId

---

## 5. API 接口

| 方法 | 路径 | 说明 | 鉴权 |
|------|------|------|------|
| POST | /api/auth/register | 注册（手机号+密码） | 无 |
| POST | /api/auth/login | 登录（手机号+密码） | 无 |
| POST | /api/auth/refresh | 刷新 access_token | refresh_token（请求体） |
| GET | /api/users/me | 获取当前用户信息 | JWT |
| PATCH | /api/users/me | 更新昵称/头像 | JWT |

---

## 6. 数据流

### 注册流程
```
POST /auth/register { phone, password }
  → ValidationPipe 校验手机号格式、密码长度
  → AuthService.register()
    → UserService.create() 检查手机号唯一性
    → bcrypt.hash(password, 10)
    → 保存用户
    → 生成 access_token（15min）+ refresh_token（7d）
    → 保存 refresh_token 到 refresh_tokens 表
  → 返回 { accessToken, refreshToken, user }
```

### 登录流程
```
POST /auth/login { phone, password }
  → AuthService.login()
    → UserService.findByPhone()
    → bcrypt.compare(password, user.passwordHash)
    → 生成 access_token + refresh_token
    → 保存 refresh_token 到 refresh_tokens 表
  → 返回 { accessToken, refreshToken, user }
```

### 受保护接口请求流程
```
GET /users/me  Authorization: Bearer <access_token>
  → JwtAuthGuard → JwtStrategy.validate()
    → 验证签名和过期时间
    → 返回 { userId, phone } 挂到 request.user
  → UserController.getMe(@CurrentUser() user)
    → UserService.findById(user.userId)
  → 返回用户信息（不含 passwordHash）
```

### Token 刷新流程
```
POST /auth/refresh { refreshToken }
  → AuthService.refresh()
    → 查 refresh_tokens 表验证有效性
    → 生成新 access_token
    → 轮换 refresh_token（旧的作废，生成新的）
  → 返回 { accessToken, refreshToken }
```

---

## 7. 面试考点

**后端（重点）**：
- NestJS 请求生命周期：Guard → Interceptor(前) → Pipe → Controller → Interceptor(后) → ExceptionFilter
- JWT 双 Token 设计：access_token 为什么要短期？refresh_token 为什么要存服务端而不是只靠签名验证？
- bcrypt 原理：为什么不用 MD5/SHA？salt 的作用是什么？rainbow table 攻击怎么防？
- Passport 策略模式：为什么不直接在 Guard 里写验证逻辑？策略模式的开闭原则体现在哪？

**前端（轻量）**：
- Token 存储：access_token 存内存 vs localStorage 的安全性差异，HttpOnly Cookie 防 XSS 的原理
- 自动刷新：axios 响应拦截器捕获 401，用 refresh_token 换新 token 后重试原始请求
