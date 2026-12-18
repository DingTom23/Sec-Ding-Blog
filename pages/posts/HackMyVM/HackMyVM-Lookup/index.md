---
date: 2025-03-16T19:58:43+08:00
title : 'HackMyVM-Lookup'
categories:
  - Target Machine
tags:
  - hackmyvm
---

```text
$ nmap -p- 192.168.31.173 --min-rate 10000
Nmap scan report for debian (192.168.31.173)
Host is up (0.070s latency).
Not shown: 65534 closed tcp ports (reset)
PORT   STATE SERVICE
80/tcp open  http
MAC Address: 08:00:27:6F:26:40 (PCS Systemtechnik/Oracle VirtualBox virtual NIC)

$ gobuster dir -u http://192.168.31.173 -w /usr/share/wordlists/seclists/Discovery/Web-Content/directory-list-lowercase-2.3-medium.txt --random-agent -b 403,404 -x php,txt,html,zip -n -q
/index.php            [Size: 4489]
/uploads              [Size: 318] [--> http://192.168.31.173/uploads/]
/javascript           [Size: 321] [--> http://192.168.31.173/javascript/]
```
