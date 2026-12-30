import {createContext,useLayoutEffect,useRef} from 'react';
import type {ThreeEvent} from '@react-three/fiber';

type MechanismDrag={
 followerId:string;
 move:(deltaPixels:number)=>void;
 cancel:()=>void;
};

export const MechanismDragContext=createContext<MechanismDrag|null>(null);

export function useMechanismPointerDown(drag:MechanismDrag|null){
 const latest=useRef(drag);
 const release=useRef<(() => void)|null>(null);
 useLayoutEffect(()=>{latest.current=drag;},[drag]);
 useLayoutEffect(()=>()=>release.current?.(),[drag?.followerId]);
 if(!drag)return undefined;

 return (event:ThreeEvent<PointerEvent>)=>{
  const {pointerId,clientX,button,target:eventTarget}=event.nativeEvent;
  if(button!==0||release.current||!(eventTarget instanceof HTMLElement))return;
  const target=eventTarget;
  event.stopPropagation();
  // Hit-test on the mesh, then follow native capture as the preview moves the mesh.
  // Fiber 8 only sends lostpointercapture to its own internal event handlers.
  target.setPointerCapture(pointerId);
  let previousX=clientX;
  const ownerDocument=target.ownerDocument;

  function move(next:PointerEvent){
   if(next.pointerId!==pointerId)return;
   const delta=next.clientX-previousX;
   previousX=next.clientX;
   if(delta!==0)latest.current?.move(delta);
  }
  function finish(next:PointerEvent){
   if(next.pointerId===pointerId)cleanup();
  }
  function cancel(next:PointerEvent){
   if(next.pointerId!==pointerId)return;
   cleanup();
   latest.current?.cancel();
  }
  function escape(next:KeyboardEvent){
   if(next.key!=='Escape')return;
   next.preventDefault();
   next.stopPropagation();
   cleanup();
   latest.current?.cancel();
  }
  function cleanup(){
   release.current=null;
   target.removeEventListener('pointermove',move);
   target.removeEventListener('pointerup',finish);
   target.removeEventListener('pointercancel',cancel);
   target.removeEventListener('lostpointercapture',cancel);
   ownerDocument.removeEventListener('keydown',escape,{capture:true});
   if(target.hasPointerCapture(pointerId))target.releasePointerCapture(pointerId);
  }

  release.current=cleanup;
  target.addEventListener('pointermove',move);
  target.addEventListener('pointerup',finish);
  target.addEventListener('pointercancel',cancel);
  target.addEventListener('lostpointercapture',cancel);
  ownerDocument.addEventListener('keydown',escape,{capture:true});
 };
}
