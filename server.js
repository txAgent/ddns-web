const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { dnspod } = require('tencentcloud-sdk-nodejs');

const app = express();
const PORT = process.env.PORT || 3000;

const CONFIG_PATH = path.join(__dirname, 'config.json');
const LAST_IP_PATH = path.join(__dirname, 'last_ip.txt');
const LOG_PATH = path.join(__dirname, 'logs.json');

let config = {};
let ddnsClient = null;
let lastCheckTime = null;
let currentPublicIP = null;
let currentRecordIP = null;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function loadConfig() {
  try {
    const data = fs.readFileSync(CONFIG_PATH, 'utf8');
    const fileConfig = JSON.parse(data);
    
    config = {
      secretId: process.env.TENCENT_SECRET_ID || fileConfig.secretId,
      secretKey: process.env.TENCENT_SECRET_KEY || fileConfig.secretKey,
      domain: fileConfig.domain,
      subDomain: fileConfig.subDomain,
      recordType: fileConfig.recordType || 'A',
      checkInterval: fileConfig.checkInterval || 300,
      port: fileConfig.port || 3000
    };
    
    console.log('✓ 配置文件加载成功');
  } catch (err) {
    console.error('✗ 配置文件加载失败:', err.message);
    process.exit(1);
  }
}

function initClient() {
  const Client = dnspod.v20210323.Client;
  ddnsClient = new Client({
    credential: {
      secretId: config.secretId,
      secretKey: config.secretKey
    },
    region: '',
    profile: {
      signMethod: 'TC3-HMAC-SHA256',
      httpProfile: {
        endpoint: 'dnspod.tencentcloudapi.com'
      }
    }
  });
}

function log(msg, type = 'info') {
  const now = new Date();
  const logEntry = {
    time: now.toISOString(),
    type,
    message: msg
  };
  
  console.log(`[${now.toISOString()}] ${msg}`);
  
  let logs = [];
  try {
    if (fs.existsSync(LOG_PATH)) {
      logs = JSON.parse(fs.readFileSync(LOG_PATH, 'utf8'));
    }
  } catch (e) {}
  
  logs.unshift(logEntry);
  logs = logs.slice(0, 100);
  fs.writeFileSync(LOG_PATH, JSON.stringify(logs, null, 2));
}

async function getPublicIP() {
  const services = [
    'https://api.ipify.org?format=json',
    'https://api.my-ip.io/v2/ip.json',
    'https://ipinfo.io/json'
  ];

  for (const url of services) {
    try {
      const res = await fetch(url);
      const data = await res.json();
      let ip = data.ip;
      if (url.includes('ipinfo')) {
        ip = data.ip;
      }
      if (ip) {
        return ip;
      }
    } catch (err) {
      console.log(`获取IP失败 (${url}): ${err.message}`);
    }
  }
  throw new Error('无法获取公网IP');
}

function getLastIP() {
  try {
    if (fs.existsSync(LAST_IP_PATH)) {
      return fs.readFileSync(LAST_IP_PATH, 'utf8').trim();
    }
  } catch (err) {
    log(`读取历史IP失败: ${err.message}`, 'error');
  }
  return null;
}

function saveLastIP(ip) {
  try {
    fs.writeFileSync(LAST_IP_PATH, ip, 'utf8');
  } catch (err) {
    log(`保存IP失败: ${err.message}`, 'error');
  }
}

async function getRecordList() {
  const result = await ddnsClient.DescribeRecordList({
    Domain: config.domain
  });

  const records = result.RecordList || [];
  const record = records.find(r => r.Name === config.subDomain && r.Type === config.recordType);

  if (!record) {
    throw new Error(`未找到 ${config.subDomain}.${config.domain} 的${config.recordType}记录`);
  }

  return record;
}

async function updateDNSRecord(recordId, newIP) {
  await ddnsClient.ModifyRecord({
    Domain: config.domain,
    RecordId: parseInt(recordId),
    RecordType: config.recordType,
    RecordLine: '默认',
    Value: newIP
  });
}

async function checkAndUpdate() {
  try {
    lastCheckTime = new Date().toISOString();
    currentPublicIP = await getPublicIP();
    const lastIP = getLastIP();

    log(`检查IP: 当前 ${currentPublicIP}, 上次 ${lastIP || '无'}`);

    if (currentPublicIP === lastIP) {
      log('IP无变化，跳过', 'info');
      return { 
        success: true, 
        updated: false, 
        message: 'IP无变化',
        currentIP: currentPublicIP
      };
    }

    const record = await getRecordList();
    currentRecordIP = record.Value;

    log(`IP变化: ${lastIP || '无'} -> ${currentPublicIP}, DNS记录: ${currentRecordIP}`);

    if (record.Value === currentPublicIP) {
      log('DNS记录已是最新IP，跳过', 'info');
      saveLastIP(currentPublicIP);
      return { 
        success: true, 
        updated: false, 
        message: 'DNS记录已是最新',
        currentIP: currentPublicIP
      };
    }

    await updateDNSRecord(record.RecordId, currentPublicIP);
    saveLastIP(currentPublicIP);
    currentRecordIP = currentPublicIP;
    
    log(`✓ DNS记录更新成功: ${record.Value} -> ${currentPublicIP}`, 'success');
    
    return { 
      success: true, 
      updated: true, 
      message: `DNS已更新: ${record.Value} -> ${currentPublicIP}`,
      currentIP: currentPublicIP,
      oldIP: record.Value
    };

  } catch (err) {
    log(`错误: ${err.message}`, 'error');
    return { 
      success: false, 
      error: err.message 
    };
  }
}

let logs = [];
function getLogs() {
  try {
    if (fs.existsSync(LOG_PATH)) {
      logs = JSON.parse(fs.readFileSync(LOG_PATH, 'utf8'));
    }
  } catch (e) {}
  return logs;
}

app.get('/api/status', async (req, res) => {
  res.json({
    success: true,
    data: {
      config: {
        domain: config.domain,
        subDomain: config.subDomain,
        recordType: config.recordType,
        checkInterval: config.checkInterval
      },
      status: {
        lastCheckTime,
        currentPublicIP,
        currentRecordIP,
        lastIP: getLastIP()
      }
    }
  });
});

app.get('/api/check', async (req, res) => {
  const result = await checkAndUpdate();
  res.json(result);
});

app.get('/api/logs', (req, res) => {
  res.json({
    success: true,
    data: getLogs()
  });
});

app.get('/api/config', (req, res) => {
  res.json({
    success: true,
    data: {
      domain: config.domain,
      subDomain: config.subDomain,
      recordType: config.recordType,
      checkInterval: config.checkInterval,
      port: config.port
    }
  });
});

app.post('/api/config', (req, res) => {
  try {
    const newConfig = { ...config, ...req.body };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(newConfig, null, 2));
    config = newConfig;
    initClient();
    log('配置已更新', 'info');
    res.json({ success: true, message: '配置已更新' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function main() {
  loadConfig();
  initClient();
  
  console.log(`
╔══════════════════════════════════════════════════╗
║   腾讯云 DNSPod 动态DNS Web管理工具               ║
║   域名: ${config.domain}                              ║
║   端口: ${config.port || PORT}                               ║
║   访问: http://localhost:${config.port || PORT}                  ║
╚══════════════════════════════════════════════════╝
  `);
  
  checkAndUpdate();
  setInterval(checkAndUpdate, config.checkInterval * 1000);

  app.listen(config.port || PORT, () => {
    log('Web服务已启动', 'success');
  });
}

main();
