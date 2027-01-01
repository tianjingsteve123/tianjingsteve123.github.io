"use strict";
const button=document.getElementById('zoom-diagram'),picture=document.querySelector('.architecture-scroll');
button.addEventListener('click',()=>{const zoomed=picture.classList.toggle('zoomed');button.setAttribute('aria-pressed',String(zoomed));button.textContent=zoomed?'恢复概览':'放大图并横向浏览';});
