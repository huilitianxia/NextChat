// The two generic invokers in McNeel's 8.35 Emscripten glue use new Function.
// Build equivalent closures for this pinned version. Do not weaken the document CSP.
// These closures implement the same calling convention, with no code from a model.
const es=require('esbuild');
module.exports=function staticBindings(source){
 let s=source.toString('utf8');
 const replace=(left,right,text)=>{
   const i=s.indexOf(left),j=s.indexOf(right,i+1);if(i<0||j<0||s.indexOf(left,i+1)!==-1)throw Error('Unexpected Rhino binding layout: '+left);
   s=s.slice(0,i)+text+s.slice(j)
 };
 replace('function createJsInvoker(','function craftInvokerFunction(',`
 function createJsInvoker(types,isMethod,returns,isAsync){
   const count=types.length-2,stacked=usesDestructorStack(types);
   return function(name,bindingError,invoke,fn,clean,result,receiver,...wires){
     return function(...values){
       const stack=stacked?[]:null,params=[fn];
       if(isMethod)params.push(receiver(stack,this));
       for(let i=0;i<count;i++)params.push(wires[i](stack,values[i]));
       const output=invoke(...params);
       if(stacked)clean(stack);
       else{
         let n=count,k=1;
         for(let i=isMethod?1:2;i<types.length;i++,k++){
           if(types[i].destructorFunction!==null){const destructor=wires[n++];destructor(params[k])}
         }
       }
       if(returns)return result(output);
     }
   }
 }
 `);
 replace('var __emval_create_invoker=','var __emval_equals=',`
 var __emval_create_invoker=(count,ptr,kind)=>{
    const [ret,...types]=emval_lookupTypes(count,ptr),toReturn=ret.toWireType.bind(ret);
    const readers=types.map(t=>t.readValueFromPointer.bind(t));
    function caller(handle,method,destructorsRef,args){
       const values=readers.map((read,i)=>read(args+8*i));let v;
       if(kind===3)v=values[values.length-1];
       else{
         const obj=Emval.toValue(handle);
         if(kind===0)v=obj(...values);
         else if(kind===1)v=obj[getStringOrSymbol(method)](...values);
         else if(kind===2)v=Reflect.construct(obj,values);
         else throw Error('Unexpected embind invoker kind');
       }
       if(!ret.isVoid)return emval_returnValue(toReturn,destructorsRef,v);
    }
    return emval_addMethodCaller(createNamedFunction('methodCaller',caller));
 };
 `);
 if(/new Function\(|\beval\(/.test(s))throw Error('Check CSP support before upgrading glue.');
 return Buffer.from(es.transformSync(s,{format:'iife',globalName:'CanopyRhino',define:{'import.meta.url':'"blob:canopy"'},target:'es2021',minify:true,legalComments:'inline'}).code);
};
