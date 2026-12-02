"""Single declarative catalog consumed by Rust, the CLI and the web UI."""
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
categories=[('datetime','日期与时间','Clock','时间、时区与日历'),('data','数据格式','Braces','结构化数据，清晰有序'),('encoding','编码与转义','Binary','文本与字节的不同表达'),('checksum','摘要与校验','ShieldCheck','计算、比对与确认'),('text','文本处理','Text','整理每一段文字'),('generator','生成器','Sparkles','创造所需的标识与内容'),('image','图像与二维码','ScanLine','在像素与信息之间'),('web','Web 与网络','Globe','解析网络世界的结构'),('converter','换算工具','ArrowLeftRight','把数值换一种方式表达'),('office','内容与办公','FileText','让内容更易阅读与分享')]
categories.insert(7,('pdf','PDF','FileText','Local document and page tools'))
tools=[]
def sel(k,label,choices,default=None,ops=None):
    choices=[{'value':a,'label':b} if isinstance((a,b),tuple) else None for a,b in [x if isinstance(x,tuple) else (x,x) for x in choices]]
    return dict(id=k,label=label,type='select',choices=choices,default=default if default is not None else choices[0]['value'],**({'whenOps':ops} if ops else {}))
def field(k,label,default='',kind='text',ops=None):return dict(id=k,label=label,type=kind,default=default,**({'whenOps':ops} if ops else {}))
def num(k,label,default,ops=None):return field(k,label,default,'number',ops)
def flag(k,label,default=False,ops=None):return field(k,label,default,'checkbox',ops)
def tool(cat,id,name,desc,ops,sample='',options=None,secondary=None,kind='text',keywords=''):
    operations=[dict(id=a,label=b) for a,b in ops]
    tools.append(dict(id=id,category=cat,name=name,description=desc,operations=operations,sample=sample,options=options or [],secondary=secondary,inputKind=kind,keywords=keywords))
def fmt():return sel('format','输出格式',['png','jpeg','webp','bmp'])
def counts(n=1):return num('count','生成数量',n)
def dis():return sel('disambiguation','重复本地时间处理',[('reject','报错'),('earlier','较早时刻'),('later','较晚时刻')])
z=field('timezone','IANA 时区','UTC')
tool('datetime','timestamp','时间戳转换','时间戳与日期互转，精确到纳秒。',[('from-unix','时间戳转日期'),('to-unix','日期转时间戳')],'0',[sel('unit','时间戳单位',[('s','秒'),('ms','毫秒'),('us','微秒'),('ns','纳秒')]),z,sel('rounding','降低精度',[('exact','必须精确'),('floor','向下取整'),('truncate','向零截断')]),dis()],keywords='unix timestamp epoch 时间')
tool('datetime','timezone','时区转换','在世界各地对照同一时刻。',[('convert','转换')],'2026-11-28 09:00:00',[field('from','来源时区','Asia/Shanghai'),field('targets','目标时区（逗号分隔）','UTC,America/New_York,Europe/London,Asia/Tokyo'),dis()])
tool('datetime','datecalc','日期计算','区分日历日期与固定时长的计算。',[('add','日期加减'),('difference','日期间隔'),('info','日期信息')],'2026-11-28 12:00:00',[z,num('amount','增减数量',7,['add']),sel('unit','计算单位',['days','weeks','hours','minutes','seconds'],ops=['add']),dis()],secondary='2026-12-01 12:00:00')
tool('datetime','cron','Cron 工具','校验调度表达式，预览后续执行时刻。',[('inspect','解析与预览')],'*/15 * * * *',[sel('dialect','表达式方言',[('unix5','5 字段：分钟起'),('seconds6','6 字段：秒起'),('year7','7 字段：含年份，星期 1–7')]),z,field('start','起始时间（留空使用当前时间）',''),counts(10)])
js='{"project":"kittray","users":[{"name":"小明","id":9007199254740993}],"ready":true}'
tool('data','json','JSON 工具','保持数值精度，让数据一目了然。',[('format','格式化'),('minify','压缩'),('validate','校验'),('tree','树形查看'),('sort','键排序'),('path','路径取值')],js,[sel('indent','缩进',['2','4',('tab','Tab')],ops=['format']),field('path','JSON Pointer','/users/0/name',ops=['path'])],keywords='json formatter pretty')
tool('data','yaml','YAML 工具','格式化、校验及多文档查看。',[('format','格式化'),('validate','校验'),('inspect','查看文档')],'project: kittray\nfeatures:\n  - CLI\n  - Web\n  - Desktop\n')
tool('data','toml','TOML 工具','整理配置，检查表与字段。',[('format','格式化'),('validate','校验'),('inspect','字段查看')],'[project]\nname = "kittray"\nversion = "0.1.0"\n')
csvopts=[sel('delimiter','分隔符',[',',('tab','Tab'),';']),flag('headers','首行为表头',True),field('columns','选择列（空为全部）','')]
tool('data','csv','CSV 工具','预览表格，选择列并导出。',[('preview','表格预览'),('export','整理导出')],'name,role\nAlice,Developer\n小明,Designer',csvopts)
tool('data','data-convert','数据格式转换','在 JSON、YAML、TOML 和 CSV 之间转换。',[('convert','转换')],'{"name":"kittray","version":"0.1.0"}',[sel('from','来源格式',['json','yaml','toml','csv']),sel('to','目标格式',['yaml','json','toml','csv'])]+csvopts)
tool('encoding','base64','Base64','文本或文件编码，以及精确的二进制解码。',[('encode','编码'),('decode','解码')],'Hello, 世界',[flag('urlSafe','URL-safe'),flag('padding','使用 Padding',True),flag('ignoreWhitespace','解码时忽略空白',False,['decode'])],kind='bytes',keywords='base64 编解码')
tool('encoding','url-codec','URL 编解码','处理 URL 组件与表单编码。',[('encode','编码'),('decode','解码')],'hello world / 你好',[sel('mode','编码模式',[('component','URL 组件'),('form','表单（空格为 +）')])])
tool('encoding','hex','Hex 编解码','在原始字节与十六进制之间转换。',[('encode','编码'),('decode','解码')],'Hello',[flag('uppercase','大写字母'),field('separator','字节分隔符',' ')],kind='bytes')
tool('encoding','unicode','Unicode 转义','转义、还原与查看 Unicode 码点。',[('encode','转义'),('decode','还原'),('codepoints','码点查看')],'你好 👋')
tool('encoding','html-entity','HTML 实体','转换 HTML 特殊字符与实体。',[('encode','编码'),('decode','解码')],'<div title="Hello">你好 & 世界</div>',[sel('style','实体样式',[('named','命名实体'),('numeric','数字实体')])])
hashfmt=sel('format','摘要格式',[('hex','小写 Hex'),('upper','大写 Hex'),('base64','Base64')])
tool('checksum','hash','Hash 摘要','文件与文本摘要计算、多算法对照及比对。',[('digest','计算摘要'),('all','全部算法')],'hello',[sel('algorithm','算法',[('sha256','SHA-256'),('sha512','SHA-512'),('md5','MD5')]),hashfmt,field('expected','期望摘要（可选）','')],kind='bytes',keywords='md5 sha256 sha512 hash')
tool('checksum','hmac','HMAC','使用密钥生成消息认证码。',[('digest','计算与比对')],'hello',[sel('algorithm','算法',['sha256','sha512']),field('key','密钥','secret','password'),sel('keyFormat','密钥编码',['text','hex','base64']),hashfmt,field('expected','期望摘要（可选）','')],kind='bytes')
tool('checksum','crc','CRC 校验','明确变体与参数，计算 CRC32。',[('checksum','计算校验和')],'123456789',[sel('variant','CRC32 变体',[('iso-hdlc','ISO-HDLC'),('castagnoli','Castagnoli / CRC32C'),('mpeg2','MPEG-2')]),field('expected','期望 Hex（可选）','')],kind='bytes')
tool('text','text-stats','文本统计','分别统计字节、码点、字符、词与行。',[('stats','统计')],'你好，世界！\nHello, world 👨‍👩‍👧‍👦')
tool('text','lines','行处理','去重、排序、筛选与逐行编辑。',[('dedup','去重'),('sort','排序'),('remove-empty','去空行'),('filter','筛选'),('number','加行号'),('affix','前后缀'),('join','合并'),('split','分隔')],'apple\nbanana\napple\n\norange',[flag('ignoreCase','忽略大小写',False,['dedup','sort']),flag('descending','降序',False,['sort']),field('pattern','正则表达式','a',ops=['filter']),flag('invert','反向筛选',False,['filter']),field('separator','分隔符',', ',ops=['number','join','split']),field('prefix','前缀','',ops=['affix']),field('suffix','后缀','',ops=['affix'])])
tool('text','case','大小写与命名','转换大小写与常用代码命名风格。',[(x,y) for x,y in [('camel','camelCase'),('pascal','PascalCase'),('snake','snake_case'),('kebab','kebab-case'),('upper','大写'),('lower','小写'),('title','首字母大写')]],'hello kittray world')
tool('text','whitespace','空白与换行','显式整理空白、换行和 BOM。',[('trim','行首尾清理'),('collapse','合并空白'),('tabs-to-spaces','Tab 转空格'),('spaces-to-tabs','空格转 Tab'),('lf','转 LF'),('crlf','转 CRLF'),('bom','检查 BOM')],'  Hello   world  \n\tkittray\t',[num('width','Tab 宽度',4)])
tool('text','diff','文本对比','逐行与行内高亮对比两段文本。',[('compare','对比')],'Hello world\nkittray v1',[flag('ignoreWhitespace','忽略行首尾空白')],secondary='Hello, world!\nkittray v2')
tool('text','regex','正则测试','查看匹配与捕获组，预览替换结果。',[('match','查找匹配'),('replace','替换')],'hello 123 world 456',[field('pattern','正则表达式','(\\w+)'),field('replacement','替换内容','[$1]',ops=['replace']),flag('ignoreCase','忽略大小写'),flag('multiline','多行'),flag('dotAll','点匹配换行'),flag('global','全局替换',True,['replace'])])
tool('generator','uuid','UUID 生成','生成 UUID v4 / v7，支持批量导出。',[('generate','生成')],options=[sel('version','UUID 版本',['v4','v7']),counts(),flag('hyphens','保留连字符',True),flag('uppercase','大写')],kind='none')
chars=[num('length','长度',20),counts(),flag('lowercase','小写字母',True),flag('uppercase','大写字母',True),flag('digits','数字',True),flag('symbols','符号',True),flag('excludeAmbiguous','排除易混淆字符'),field('charset','自定义字符集（覆盖以上选项）',''),flag('unique','结果去重')]
tool('generator','password','密码生成','使用安全随机源，满足选择的字符集。',[('generate','生成')],options=chars,kind='none')
tool('generator','random','随机数据','生成范围内整数或自定义随机字符串。',[('string','字符串'),('integer','整数')],options=[num('length','字符串长度',16,['string']),counts(10),field('min','最小整数','0',ops=['integer']),field('max','最大整数','100',ops=['integer']),field('charset','字符集','abcdefghijklmnopqrstuvwxyz0123456789',ops=['string']),flag('unique','结果去重')],kind='none')
tool('generator','placeholder','占位文本','按段落与长度生成中文或英文内容。',[('generate','生成')],options=[sel('language','语言',[('zh','中文'),('en','英文')]),counts(3),num('length','每段字符数',120),sel('format','输出格式',['text','markdown'])],kind='none')
tool('image','qr','二维码生成','本地生成二维码，支持 Wi-Fi 模板与导出。',[('text','文本 / URL'),('wifi','Wi-Fi')],'https://example.com',[sel('level','纠错等级',['M','L','Q','H']),num('scale','模块倍率',8),sel('format','导出格式',['svg','png']),sel('security','Wi-Fi 安全类型',['WPA','WEP','nopass'],ops=['wifi']),flag('hidden','隐藏网络',False,['wifi'])],secondary='Wi-Fi 密码')
tool('image','qr-read','二维码识别','读取图片中的二维码，支持多个结果。',[('decode','识别')],kind='image')
tool('image','barcode','条码生成','Code128 B、EAN13 与 Code39。',[('generate','生成')],'KITTRAY2026',[sel('type','条码类型',[('code128','Code128 B'),('ean13','EAN13（12/13 位）'),('code39','Code39')]),num('height','高度',100),num('scale','模块倍率',2),sel('format','导出格式',['svg','png'])])
tool('image','image-resize','图像尺寸与裁剪','读取图片尺寸，缩放、裁剪或旋转。',[('resize','调整尺寸'),('crop','裁剪'),('rotate','旋转'),('info','图片信息')],options=[num('width','宽度',320,['resize','crop']),num('height','高度',240,['resize','crop']),num('x','左侧坐标',0,['crop']),num('y','顶部坐标',0,['crop']),flag('keepAspect','保持比例',True,['resize']),sel('angle','旋转角度',['90','180','270'],ops=['rotate']),fmt()],kind='image')
image_options=[fmt(),num('quality','JPEG 质量',85),sel('compression','PNG 压缩',['default','fast','best']),field('background','透明区域底色','#ffffff'),sel('animation','动画处理',[('reject','检测到动画时报错'),('first','明确提取首帧')]),sel('metadata','EXIF 元数据',[('strip','移除（默认）'),('preserve','保留（含定位信息）')]),num('width','最大宽度（0 为原始）',0),num('height','最大高度（0 为原始）',0),flag('keepAspect','保持比例',True)]
tool('image','image-convert','图片格式转换','批量转换 PNG、JPEG、WebP、BMP，处理透明度、方向与色彩。',[('convert','格式转换')],options=image_options,kind='image',keywords='image photo batch png jpg jpeg webp bmp gif ico 图片 批量')
tool('image','image-compress','图片压缩','按格式调整压缩设置，预览体积变化并批量导出。',[('compress','压缩')],options=image_options,kind='image',keywords='image compression optimize batch 图片压缩')
tool('image','image-icon','图标生成','生成多尺寸 ICO，保留比例、透明留白或居中裁剪。',[('generate','生成 ICO')],options=[field('sizes','图标尺寸（逗号分隔）','16,32,48,64,128,256'),sel('fit','适配方式',[('contain','等比留白'),('cover','居中裁剪')]),flag('transparent','透明背景',True),field('background','背景色','#ffffff'),sel('animation','动画处理',[('reject','检测到动画时报错'),('first','明确提取首帧')])],kind='image',keywords='ico favicon icon 图标')

pdf_password=field('password','Current PDF password','','password')
pdf_pages=field('pages','Pages (1-3,5 or all)','all')
tool('pdf','pdf-pages','PDF pages','Merge, split, extract, delete, reorder, reverse, and rotate PDF pages.',[('merge','Merge'),('split','Split'),('extract','Extract'),('delete','Delete pages'),('reorder','Reorder'),('reverse','Reverse'),('rotate','Rotate')],options=[pdf_password,{**pdf_pages,'whenOps':['split','extract','delete','reorder','rotate']},num('chunkSize','Pages per part',1,['split']),sel('angle','Clockwise rotation',['90','180','270'],ops=['rotate'])],kind='pdf',keywords='pdf merge split extract rotate 合并 拆分 旋转')
tool('pdf','pdf-images','PDF and images','Create a PDF from images, or render PDF pages as PNG or JPEG.',[('to-pdf','Images to PDF'),('to-images','PDF to images')],options=[{**pdf_password,'whenOps':['to-images']},{**pdf_pages,'whenOps':['to-images']},sel('paper','Page size',[('a4','A4'),('letter','US Letter'),('image','Match image')],ops=['to-pdf']),num('margin','Margin (points)',24,['to-pdf']),num('dpi','Resolution (DPI)',96),sel('format','Image format',['png','jpeg'],ops=['to-images']),num('quality','JPEG quality',90,['to-images']),sel('animation','Animated images',[('reject','Reject animation'),('first','Extract first frame')],ops=['to-pdf'])],kind='pdf',keywords='pdf images png jpeg 图片 PDF')
tool('pdf','pdf-text','PDF text','Extract the existing text layer from selected PDF pages.',[('extract','Extract text')],options=[pdf_password,pdf_pages],kind='pdf',keywords='pdf text extract 文本 提取')
tool('pdf','pdf-info','PDF information','Inspect page count, version, metadata, page boxes, and rotation.',[('inspect','Inspect')],options=[pdf_password],kind='pdf',keywords='pdf info metadata 信息 页数')
tool('pdf','pdf-metadata','PDF metadata','Inspect, replace, or clear document information and XMP metadata.',[('inspect','Inspect'),('edit','Edit'),('clear','Clear')],options=[pdf_password,field('title','Title','kittray',ops=['edit']),field('author','Author','',ops=['edit']),field('subject','Subject','',ops=['edit']),field('keywords','Keywords','',ops=['edit'])],kind='pdf',keywords='pdf metadata title author 元数据')
tool('pdf','pdf-compress','PDF optimization','Remove unreachable objects and compress streams without rasterizing pages.',[('optimize','Optimize')],options=[pdf_password],kind='pdf',keywords='pdf compress optimize 压缩 优化')
tool('pdf','pdf-security','PDF passwords','Add AES-256 password protection or decrypt a PDF using its password.',[('encrypt','Encrypt'),('decrypt','Decrypt')],options=[pdf_password,field('newPassword','New opening password','','password',['encrypt']),field('ownerPassword','Owner password (optional)','','password',['encrypt'])],kind='pdf',keywords='pdf password encrypt decrypt 加密 解密 密码')

tool('web','url','URL 解析与构建','查看结构，编辑并保留重复查询参数。',[('parse','结构解析'),('query','Query 编辑'),('build','构建 URL')],'https://example.com:8443/docs?q=hello&tag=rust&tag=wasm#start',[field('scheme','协议（空为保留）','',ops=['build']),field('host','主机（空为保留）','',ops=['build']),field('port','端口（空为保留）','',ops=['build']),field('path','路径（空为保留）','',ops=['build']),field('fragment','Fragment（空为保留）','',ops=['build'])],secondary='[["q","hello"],["tag","rust"],["tag","wasm"]]')
tool('web','jwt','JWT 查看','仅解码查看内容，不验证签名。',[('inspect','查看')],'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMiLCJuYW1lIjoiVG9vbGtpdHMiLCJpYXQiOjE3MDAwMDAwMDB9.demo')
tool('web','ip','IP 与 CIDR','查看网段范围、地址数量与数值表示。',[('inspect','解析')],'192.168.1.10/24',keywords='ipv4 ipv6 subnet cidr 掩码')
tool('web','http-status','HTTP 状态码','离线查询标准状态码与含义。',[('search','查询')],'404')
tool('web','mime','MIME 查询','通过扩展名或 MIME 类型双向查询。',[('search','查询')],'json')
tool('converter','radix','进制转换','精确整数转换，支持位宽与补码解释。',[('convert','转换')],'255',[sel('from','来源进制',[('10','十进制'),('2','二进制'),('8','八进制'),('16','十六进制')]),num('width','位宽',64),flag('signed','有符号补码')])
tool('converter','storage','存储大小换算','区分十进制与二进制存储单位。',[('convert','转换')],'1024',[sel('from','来源单位',['B','kB','MB','GB','TB','PB','KiB','MiB','GiB','TiB','PiB'],'MB'),num('precision','小数位数',6)])
unitlist=['mm','cm','m','km','in','ft','yd','mi','mg','g','kg','t','lb','oz','mm2','cm2','m2','km2','ha','mL','L','m3','ms','s','min','h','day','week','C','F','K']
tool('converter','units','通用单位换算','长度、质量、面积、体积、温度与时长。',[('convert','转换')],'1000',[sel('from','来源单位',unitlist,'m'),sel('to','目标单位',unitlist,'km')])
tool('converter','color','颜色转换','HEX、RGB、HSL 与透明度互转。',[('convert','转换')],'#3b82f6')
tool('converter','calculator','表达式计算','高精度十进制计算，不执行任意代码。',[('calculate','计算')],'(0.1 + 0.2) * 100 + sqrt(144)',keywords='计算器 calculator math')
tool('office','markdown','Markdown 工具','编辑与安全预览，支持表格和任务列表。',[('render','预览 / HTML')],'# Hello, kittray\n\n一个本地优先的工具箱。\n\n- [x] CLI\n- [x] Web\n- [x] Desktop\n\n```rust\nfn main() { println!("Hello"); }\n```')
tool('office','table','表格排版','粘贴表格数据，输出 Markdown 表格。',[('format','排版')],'名称\t语言\t平台\nkittray\tRust\tCLI / Web / Desktop',[sel('delimiter','输入分隔符',[('tab','Tab'),',',';']),flag('headers','首行为表头',True),sel('align','对齐方式',[('left','左对齐'),('center','居中'),('right','右对齐')])])
tool('office','chinese','中文排版','预览全半角、间距与标点的修改。',[('spacing','中英文间距'),('halfwidth','全角转半角'),('fullwidth','半角转全角'),('punctuation','中文标点')],'使用Rust构建kittray,让工作更简单!')
tool('office','money','数字金额大写','精确转换人民币大写金额，明确舍入规则。',[('convert','转换')],'1234567.89',[sel('rounding','超过两位小数时',[('exact','报错，不舍入'),('half-up','四舍五入')])])
assert len(tools)==55
ROOT.joinpath('catalog.json').write_text(json.dumps({'categories':[dict(id=a,name=b,icon=c,description=d) for a,b,c,d in categories],'tools':tools},ensure_ascii=False,indent=2)+'\n')
print('Catalog:',len(categories),'categories,',len(tools),'tools,',sum(len(t['operations']) for t in tools),'operations')
