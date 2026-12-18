---
date: 2026-03-25T20:54:14+08:00
title : 'Include'
categories:
  - Target Machine
tags:
  - tryhackme
---

````text
---
date: 2025-03-25T12:30:00Z
title : 'TryHackMe-Include'
tags: ["tryhackme"]
featured: false
---
## 信息收集
```bash
$ nmap -p- 10.48.170.64 --min-rate 5000
Starting Nmap 7.98 ( https://nmap.org ) at 2026-03-25 08:44 -0400
Nmap scan report for 10.48.170.64
Host is up (0.21s latency).
Not shown: 65527 closed tcp ports (reset)
PORT      STATE SERVICE
22/tcp    open  ssh
25/tcp    open  smtp
110/tcp   open  pop3
143/tcp   open  imap
993/tcp   open  imaps
995/tcp   open  pop3s
4000/tcp  open  remoteanything
50000/tcp open  ibm-db2
Nmap done: 1 IP address (1 host up) scanned in 18.47 seconds
```
```bash
$ nmap -sVC -O -p 22,25,110,143,993,995,4000,50000 10.48.170.64 -oN nmapscan/nmap_tcp
Starting Nmap 7.98 ( https://nmap.org ) at 2026-03-25 08:47 -0400
Nmap scan report for 10.48.170.64
Host is up (0.22s latency).
PORT      STATE SERVICE  VERSION
22/tcp    open  ssh      OpenSSH 8.2p1 Ubuntu 4ubuntu0.11 (Ubuntu Linux; protocol 2.0)
| ssh-hostkey:
|   3072 06:9c:b9:f7:ae:7c:a7:ed:58:6e:0e:0d:c4:6c:9d:48 (RSA)
|   256 92:3f:48:e9:a9:40:83:8e:e3:36:19:02:9b:27:4c:fd (ECDSA)
|_  256 b6:91:d4:9b:0a:d9:5c:4e:fd:95:3b:32:dc:f9:79:87 (ED25519)
25/tcp    open  smtp     Postfix smtpd
| ssl-cert: Subject: commonName=ip-10-10-31-82.eu-west-1.compute.internal
| Subject Alternative Name: DNS:ip-10-10-31-82.eu-west-1.compute.internal
| Not valid before: 2021-11-10T16:53:34
|_Not valid after:  2031-11-08T16:53:34
|_smtp-commands: mail.filepath.lab, PIPELINING, SIZE 10240000, VRFY, ETRN, STARTTLS, ENHANCEDSTATUSCODES, 8BITMIME, DSN, SMTPUTF8, CHUNKING
110/tcp   open  pop3     Dovecot pop3d
|_pop3-capabilities: STLS UIDL RESP-CODES AUTH-RESP-CODE PIPELINING TOP SASL CAPA
|_ssl-date: TLS randomness does not represent time
| ssl-cert: Subject: commonName=ip-10-10-31-82.eu-west-1.compute.internal
| Subject Alternative Name: DNS:ip-10-10-31-82.eu-west-1.compute.internal
| Not valid before: 2021-11-10T16:53:34
|_Not valid after:  2031-11-08T16:53:34
143/tcp   open  imap     Dovecot imapd (Ubuntu)
| ssl-cert: Subject: commonName=ip-10-10-31-82.eu-west-1.compute.internal
| Subject Alternative Name: DNS:ip-10-10-31-82.eu-west-1.compute.internal
| Not valid before: 2021-11-10T16:53:34
|_Not valid after:  2031-11-08T16:53:34
|_imap-capabilities: LITERAL+ more ID capabilities SASL-IR post-login STARTTLS LOGIN-REFERRALS IDLE listed have LOGINDISABLEDA0001 Pre-login IMAP4rev1 OK ENABLE
993/tcp   open  ssl/imap Dovecot imapd (Ubuntu)
| ssl-cert: Subject: commonName=ip-10-10-31-82.eu-west-1.compute.internal
| Subject Alternative Name: DNS:ip-10-10-31-82.eu-west-1.compute.internal
| Not valid before: 2021-11-10T16:53:34
|_Not valid after:  2031-11-08T16:53:34
|_ssl-date: TLS randomness does not represent time
995/tcp   open  ssl/pop3 Dovecot pop3d
| ssl-cert: Subject: commonName=ip-10-10-31-82.eu-west-1.compute.internal
| Subject Alternative Name: DNS:ip-10-10-31-82.eu-west-1.compute.internal
| Not valid before: 2021-11-10T16:53:34
|_Not valid after:  2031-11-08T16:53:34
|_ssl-date: TLS randomness does not represent time
4000/tcp  open  http     Node.js (Express middleware)
|_http-title: Sign In
50000/tcp open  http     Apache httpd 2.4.41 ((Ubuntu))
|_http-title: System Monitoring Portal
| http-cookie-flags:
|   /:
|     PHPSESSID:
|_      httponly flag not set
|_http-server-header: Apache/2.4.41 (Ubuntu)
Warning: OSScan results may be unreliable because we could not find at least 1 open and 1 closed port
Aggressive OS guesses: Linux 4.15 - 5.19 (93%), Linux 4.15 (93%), Linux 5.4 (93%), Linux 3.10 (92%), Linux 5.10 - 5.19 (92%), Linux 5.4 - 5.10 (92%), Linux 3.8 - 3.16 (92%), Adtran 424RG FTTH gateway (92%), Asus RT-N10 router or AXIS 211A Network Camera (Linux 2.6) (91%), Linux 2.6.18 (91%)
No exact OS matches for host (test conditions non-ideal).
Network Distance: 3 hops
Service Info: Host:  mail.filepath.lab; OS: Linux; CPE: cpe:/o:linux:linux_kernel
OS and Service detection performed. Please report any incorrect results at https://nmap.org/submit/ .
Nmap done: 1 IP address (1 host up) scanned in 52.61 seconds
```
````
