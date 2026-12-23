import QRCode from 'qrcode';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import jsQR from 'jsqr';

export const inviteURL='https://lineage-friends.firebaseapp.com/';
// Encode one public URL at build time. No account, auth path or session ID
// is copied into invitations, and opening the code never contacts a QR service.
export async function invitePng(){
  const png=await QRCode.toBuffer(inviteURL,{errorCorrectionLevel:'Q',margin:4,scale:12,type:'png'});
  const im=await loadImage(png);
  for(const width of [im.width,215,160]){
    const ctx=createCanvas(width,width).getContext('2d');
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(im,0,0,width,width);
    const decoded=jsQR(ctx.getImageData(0,0,width,width).data,width,width);
    if(decoded?.data!==inviteURL)throw Error('Incorrect invite QR at '+width);
  }
  return png;
}
