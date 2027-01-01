"use strict";
const button=document.getElementById('zoom-diagram'),picture=document.querySelector('.architecture-scroll');
const english=document.documentElement.lang==='en';
button.addEventListener('click',()=>{const zoomed=picture.classList.toggle('zoomed');button.setAttribute('aria-pressed',String(zoomed));button.textContent=english?(zoomed?'Restore overview':'Zoom and scroll the diagram'):(zoomed?'恢复概览':'放大图并横向浏览');});
