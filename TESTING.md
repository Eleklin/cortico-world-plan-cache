# 离线测试

使用 Node.js 22.15 以上版本。先在源码根目录执行 `npm test`（模拟中英文面板），执行 `npm pack --ignore-scripts` 生成待测包。无需安装项目依赖。

集成测试使用 Windows Coopanion 0.2.30 或 0.2.31 的原版 `resources/app` 和 Coo Provider 0.4.0。下面是 PowerShell 示例，请从源码根目录运行，按实际位置调整应用目录：

```powershell
$src = (Get-Location).Path
Push-Location 'D:\Program Files\Coopanion\resources\app'
try {
  foreach ($mode in 'normal','reverse','fallback','existing') {
    node --import tsx "$src\verify.mjs" $mode
    if ($LASTEXITCODE) { throw "Failed: $mode" }
  }
  node --import tsx "$src\install.test.mjs"
  if ($LASTEXITCODE) { throw 'Install/uninstall failed' }
} finally {
  Pop-Location
}
```

`normal` / `reverse` 从应用旁边 `data/extensions/node_modules` 引用已安装的官方供应商，分别验证两种加载顺序。`fallback` 使用内置副本。`existing` 在测试进程中模拟其他补丁，验证拒绝叠加。安装测试使用临时扩展目录和应用内置的 pnpm，验证本地安装、卸载及重新加载。

测试将配置写入独立临时目录，使用假账号和模拟响应。若宿主文件与已验证版本不匹配，请先核对版本，不要绕过校验。测试中的命中数是模拟数据。
