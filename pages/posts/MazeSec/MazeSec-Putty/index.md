---
date: 2025-07-03T12:30:00Z
title : 'MazeSec-Putty'
categories:
  - Target Machine
tags:
  - mazesec
---


## 信息收集

```bash
❯ feroxbuster -u 'http://192.168.31.87/' -w /usr/share/wordlists/seclists/Discovery/Web-Content/DirBuster-2007_directory-list-2.3-medium.txt --random-agent -x php,html,txt,db,zip,rar -b 404,502 -q
200      GET        9l       32w     7910c http://192.168.31.87/assets/images/service-3.svg
200      GET        9l       48w     4050c http://192.168.31.87/assets/images/author-1.png
200      GET      889l     1389w    27045c http://192.168.31.87/
301      GET        9l       29w      353c http://192.168.31.87/assets => http://192.168.31.87/assets/
200      GET        9l       32w     7326c http://192.168.31.87/assets/images/service-4.svg
200      GET        9l       32w     5202c http://192.168.31.87/assets/images/service-1.svg
200      GET        5l      113w     1158c http://192.168.31.87/assets/images/banner-shape.svg
200      GET        5l      113w     1160c http://192.168.31.87/assets/images/hero-shape-1.svg
200      GET      148l     1301w   110943c http://192.168.31.87/assets/images/project-2.png
200      GET      415l     2489w   226802c http://192.168.31.87/assets/images/about-banner.png
200      GET      477l     2259w   186583c http://192.168.31.87/assets/images/feature-banner.png
200      GET      204l     1223w    89210c http://192.168.31.87/assets/images/blog-2.png
200      GET      228l     1275w    63833c http://192.168.31.87/assets/images/project-4.png
200      GET        9l       31w     6629c http://192.168.31.87/assets/images/service-2.svg
200      GET      103l      725w    66838c http://192.168.31.87/assets/images/project-1.png
200      GET      259l     1635w   113133c http://192.168.31.87/assets/images/project-5.png
200      GET      701l     4126w   229271c http://192.168.31.87/assets/images/hero-banner.png
200      GET       62l      125w     1322c http://192.168.31.87/assets/js/script.js
200      GET      226l     1438w    96934c http://192.168.31.87/assets/images/blog-3.png
200      GET      975l     1532w    14363c http://192.168.31.87/assets/css/style.css
200      GET       22l      182w     2314c http://192.168.31.87/assets/images/circle-shape.svg
200      GET        4l      154w     1430c http://192.168.31.87/favicon.svg
200      GET      254l     1417w    86558c http://192.168.31.87/assets/images/project-3.png
200      GET      531l     1917w   148400c http://192.168.31.87/assets/images/blog-1.png
200      GET        8l       33w     1881c http://192.168.31.87/assets/images/author-2.png
200      GET       21l      186w     2373c http://192.168.31.87/assets/images/triangle-shape-1.svg
200      GET       11l      797w     7357c http://192.168.31.87/assets/images/logo.svg
200      GET      889l     1389w    27045c http://192.168.31.87/index.html
200      GET      347l     2035w   227295c http://192.168.31.87/assets/images/Thumbs.db
200      GET       21l      180w     2313c http://192.168.31.87/assets/images/features-shape.svg
Scanning: http://192.168.31.87/
Scanning: http://192.168.31.87/assets/
Scanning: http://192.168.31.87/assets/images/
Scanning: http://192.168.31.87/assets/js/
Scanning: http://192.168.31.87/assets/css/
```