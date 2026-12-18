---
date: 2026-04-15T12:30:00Z
title : 'ULab-红日靶场一'
categories:
  - Target Machine
tags:
  - ulab
---

```bash
$ sudo nmap -sS -n -Pn -T3 --max-retries 2 -p- 192.168.111.20 -oA nmapscan/ports
Nmap scan report for 192.168.111.20
Host is up (0.065s latency).
Not shown: 65449 closed tcp ports (reset), 75 filtered tcp ports (no-response)
PORT     STATE SERVICE
80/tcp   open  http
135/tcp  open  msrpc
139/tcp  open  netbios-ssn
445/tcp  open  microsoft-ds
1025/tcp open  NFS-or-IIS
1026/tcp open  LSA-or-nterm
1027/tcp open  IIS
1028/tcp open  unknown
1029/tcp open  ms-lsa
1030/tcp open  iad1
3306/tcp open  mysql

Nmap done: 1 IP address (1 host up) scanned in 2742.65 seconds
```

当然这里不是实战了，所以我们下一个直接扫吧。

```bash
$ nmap -sVC -O -p $ports 192.168.111.20 -oA nmapscan/nmap_tcp
Starting Nmap 7.98 ( https://nmap.org ) at 2026-04-15 05:15 -0400
Nmap scan report for 192.168.111.20
Host is up (0.071s latency).

PORT     STATE SERVICE      VERSION
80/tcp   open  http         Apache httpd 2.4.23 ((Win32) OpenSSL/1.0.2j PHP/5.4.45)
|_http-server-header: Apache/2.4.23 (Win32) OpenSSL/1.0.2j PHP/5.4.45
|_http-title: phpStudy \xE6\x8E\xA2\xE9\x92\x88 2014 
135/tcp  open  msrpc        Microsoft Windows RPC
139/tcp  open  netbios-ssn  Microsoft Windows netbios-ssn
445/tcp  open  microsoft-ds Windows 7 Professional 7601 Service Pack 1 microsoft-ds (workgroup: GOD)
1025/tcp open  msrpc        Microsoft Windows RPC
1026/tcp open  msrpc        Microsoft Windows RPC
1027/tcp open  msrpc        Microsoft Windows RPC
1028/tcp open  msrpc        Microsoft Windows RPC
1029/tcp open  msrpc        Microsoft Windows RPC
1030/tcp open  msrpc        Microsoft Windows RPC
3306/tcp open  mysql        MySQL (unauthorized)
Warning: OSScan results may be unreliable because we could not find at least 1 open and 1 closed port
Device type: general purpose
Running: Microsoft Windows 7|2008|8.1
OS CPE: cpe:/o:microsoft:windows_7 cpe:/o:microsoft:windows_server_2008:r2 cpe:/o:microsoft:windows_8.1
OS details: Microsoft Windows 7 SP1 or Windows Server 2008 R2 or Windows 8.1
Network Distance: 2 hops
Service Info: Host: STU1; OS: Windows; CPE: cpe:/o:microsoft:windows

Host script results:
|_nbstat: NetBIOS name: STU1, NetBIOS user: <unknown>, NetBIOS MAC: 00:50:56:b1:ae:b7 (VMware)
|_clock-skew: mean: -2h39m32s, deviation: 4h37m07s, median: 26s
| smb-security-mode: 
|   account_used: guest
|   authentication_level: user
|   challenge_response: supported
|_  message_signing: disabled (dangerous, but default)
| smb2-security-mode: 
|   2.1: 
|_    Message signing enabled but not required
| smb2-time: 
|   date: 2026-04-15T09:18:12
|_  start_date: 2026-04-15T08:18:36
| smb-os-discovery: 
|   OS: Windows 7 Professional 7601 Service Pack 1 (Windows 7 Professional 6.1)
|   OS CPE: cpe:/o:microsoft:windows_7::sp1:professional
|   Computer name: stu1
|   NetBIOS computer name: STU1\x00
|   Domain name: god.org
|   Forest name: god.org
|   FQDN: stu1.god.org
|_  System time: 2026-04-15T17:18:12+08:00

OS and Service detection performed. Please report any incorrect results at https://nmap.org/submit/ .
Nmap done: 1 IP address (1 host up) scanned in 167.30 seconds
```

可以看到这是一个 Windows 的机器，我们优选 80 看看  

![](./img/1.png)

```bash
$ dirsearch -u http://192.168.111.20/ -q    
/usr/lib/python3/dist-packages/dirsearch/dirsearch.py:23: DeprecationWarning: pkg_resources is deprecated as an API. See https://setuptools.pypa.io/en/latest/pkg_resources.html
  from pkg_resources import DistributionNotFound, VersionConflict
[08:29:20] 403 -  215B  - http://192.168.111.20/%C0%AE%C0%AE%C0%AF
[08:29:20] 403 -  211B  - http://192.168.111.20/%3f/
[08:29:20] 403 -  210B  - http://192.168.111.20/%ff
[08:29:22] 403 -  220B  - http://192.168.111.20/.ht_wsr.txt
[08:29:22] 403 -  223B  - http://192.168.111.20/.htaccess.bak1
[08:29:22] 403 -  223B  - http://192.168.111.20/.htaccess.orig
[08:29:22] 403 -  225B  - http://192.168.111.20/.htaccess.sample
[08:29:22] 403 -  223B  - http://192.168.111.20/.htaccess.save
[08:29:22] 403 -  223B  - http://192.168.111.20/.htaccess_orig
[08:29:22] 403 -  224B  - http://192.168.111.20/.htaccess_extra
[08:29:22] 403 -  221B  - http://192.168.111.20/.htaccessBAK
[08:29:22] 403 -  221B  - http://192.168.111.20/.htaccess_sc
[08:29:22] 403 -  221B  - http://192.168.111.20/.htaccessOLD
[08:29:22] 403 -  222B  - http://192.168.111.20/.htaccessOLD2
[08:29:22] 403 -  214B  - http://192.168.111.20/.html
[08:29:22] 403 -  219B  - http://192.168.111.20/.htpasswds
[08:29:22] 403 -  213B  - http://192.168.111.20/.htm
[08:29:22] 403 -  223B  - http://192.168.111.20/.htpasswd_test
[08:29:22] 403 -  220B  - http://192.168.111.20/.httr-oauth
[08:29:40] 403 -  225B  - http://192.168.111.20/index.php::$DATA
[08:29:45] 301 -  241B  - http://192.168.111.20/phpMyAdmin  ->  http://192.168.111.20/phpMyAdmin/
[08:29:45] 301 -  241B  - http://192.168.111.20/phpmyadmin  ->  http://192.168.111.20/phpmyadmin/
[08:29:45] 200 -   71KB - http://192.168.111.20/phpinfo.php
[08:29:45] 200 -    2KB - http://192.168.111.20/phpmyadmin/README
[08:29:45] 200 -   32KB - http://192.168.111.20/phpmyadmin/ChangeLog
[08:29:46] 200 -    4KB - http://192.168.111.20/phpmyAdmin/
[08:29:46] 200 -    4KB - http://192.168.111.20/phpmyadmin/index.php
[08:29:46] 200 -    4KB - http://192.168.111.20/phpmyadmin/
[08:29:46] 200 -    4KB - http://192.168.111.20/phpMyadmin/
[08:29:46] 200 -    4KB - http://192.168.111.20/phpMyAdmin/index.php
[08:29:46] 200 -    4KB - http://192.168.111.20/phpMyAdmin/
[08:29:51] 403 -  225B  - http://192.168.111.20/Trace.axd::$DATA
[08:29:53] 403 -  226B  - http://192.168.111.20/web.config::$DATA

$ feroxbuster -k -u 'http://192.168.111.20/' -w /usr/share/wordlists/seclists/Discovery/Web-Content/DirBuster-2007_directory-list-2.3-medium.txt --random-agent -x php,html,txt,db,zip,rar -b 404,502 -q
403      GET        9l       24w        -c Auto-filtering found 404-like response and created new filter; toggle off with --dont-filter
404      GET        7l       24w        -c Auto-filtering found 404-like response and created new filter; toggle off with --dont-filter                                 
200      GET      401l      850w    14735c http://192.168.111.20/l.php
200      GET      401l      850w    14735c http://192.168.111.20/
200      GET      401l      850w    14735c http://192.168.111.20/L.php
404      GET        7l       25w      204c http://192.168.111.20/%20.html
404      GET        7l       25w      203c http://192.168.111.20/%20.zip
301      GET        7l       20w      241c http://192.168.111.20/phpmyadmin => http://192.168.111.20/phpmyadmin/
200      GET        1l        4w      331c http://192.168.111.20/phpmyadmin/js/cross_framing_protection.js
200      GET       26l      103w     8638c http://192.168.111.20/phpmyadmin/themes/pmahomme/img/logo_right.png
200      GET      569l     3423w    33434c http://192.168.111.20/phpmyadmin/themes/pmahomme/jquery/jquery-ui-1.8.16.custom.css
200      GET      238l      552w     6106c http://192.168.111.20/phpmyadmin/js/get_image.js.php
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/url.php
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/index.php
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/themes/pmahomme/layout.inc.php
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/themes/pmahomme/sprites.lib.php
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/themes/pmahomme/info.inc.php
200      GET      259l     1579w    16562c http://192.168.111.20/phpmyadmin/js/messages.php
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/main.php
301      GET        7l       20w      248c http://192.168.111.20/phpmyadmin/themes => http://192.168.111.20/phpmyadmin/themes/
200      GET      242l     1379w   116143c http://192.168.111.20/phpmyadmin/themes/pmahomme/screen.png
200      GET        1l        1w       53c http://192.168.111.20/phpmyadmin/themes/dot.gif
200      GET        9l       33w      483c http://192.168.111.20/phpmyadmin/themes/svg_gradient.php
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/themes/sprites.css.php
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/themes.php
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/themes/original/sprites.lib.php
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/themes/original/info.inc.php
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/themes/original/layout.inc.php
200      GET      206l     1158w    96813c http://192.168.111.20/phpmyadmin/themes/original/screen.png
200      GET       24l      149w    12446c http://192.168.111.20/phpmyadmin/webapp.php
200      GET       30l      118w    44480c http://192.168.111.20/phpmyadmin/favicon.ico
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/Index.php
200      GET      340l     2968w    18011c http://192.168.111.20/phpmyadmin/license
200      GET      405l     2003w   201711c http://192.168.111.20/phpmyadmin/js/jquery/jquery-ui-1.8.16.custom.js
200      GET        0l        0w    45538c http://192.168.111.20/phpmyadmin/js/functions.js
200      GET        5l       42w    92286c http://192.168.111.20/phpmyadmin/js/jquery/jquery-1.6.2+fix-9521.js
404      GET        0l        0w      221c http://192.168.111.20/phpmyadmin/image/x-icon
404      GET        0l        0w      215c http://192.168.111.20/phpmyadmin/image/
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/license.php
200      GET        6l       25w     2658c http://192.168.111.20/phpmyadmin/js/dom-drag.js
...
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/Libraries/import/xml.php
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/INDEX.php
301      GET        7l       20w      258c http://192.168.111.20/phpmyadmin/Libraries/import => http://192.168.111.20/phpmyadmin/Libraries/import/
301      GET        7l       20w      265c http://192.168.111.20/phpmyadmin/Libraries/import/upload => http://192.168.111.20/phpmyadmin/Libraries/import/upload/
404      GET        7l       25w      219c http://192.168.111.20/phpmyadmin/setup/%20.db
200      GET       41l      255w     1829c http://192.168.111.20/phpmyadmin/Libraries/import/README
200      GET      340l     2968w    18011c http://192.168.111.20/phpmyadmin/License
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/License.php
200      GET       41l      255w     1829c http://192.168.111.20/phpmyadmin/Libraries/import/readme
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/SQL.php
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/Libraries/import/XML.php
301      GET        7l       20w      248c http://192.168.111.20/phpmyadmin/locale => http://192.168.111.20/phpmyadmin/locale/
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/import.php
200      GET      126l      466w     6820c http://192.168.111.20/phpmyadmin/setup/INDEX.php
200      GET        0l        0w        0c http://192.168.111.20/phpmyadmin/Libraries/import/sql.php
200      GET      588l     4912w    32593c http://192.168.111.20/phpmyadmin/CHANGELOG
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/CHANGELOG.php
200      GET      588l     4912w    32593c http://192.168.111.20/phpmyadmin/Changelog
200      GET       86l      274w     4301c http://192.168.111.20/phpmyadmin/Changelog.php
301      GET        7l       20w      244c http://192.168.111.20/phpmyadmin/JS => http://192.168.111.20/phpmyadmin/JS/
200      GET        1l        4w      331c http://192.168.111.20/phpmyadmin/JS/cross_framing_protection.js
...
```

就是 phpmyadmin 的东西  

![](./img/2.png)  

有个后台，登录一下

```
root : root
```

这个是默认数据库的密码，这里需要使用的就是这个数据库的密码  

![](./img/3.png)

登录成功  

![](./img/4.png)

脱个库  
然后我大体看了一下，因为我们是root用户，所以其他用户权限我们不太关注到。然后我看到有个数据库叫做 newyxcms
管理员 admin 的密码是 168a73655bfecefdb15b14984dd2ad60，简单爆破一下是 123456
但是暂时感觉没啥用，我们直接进行一个webshell的获取  

---
Done.
