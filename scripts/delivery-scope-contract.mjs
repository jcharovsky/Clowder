const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const check=(ok,message)=>{if(!ok)throw new Error(message);};

export function validateDeliveryPartition(included,deferred,mode='delivery'){
  check(Array.isArray(included)&&Array.isArray(deferred),`${mode} scope partitions must be arrays`);
  check(new Set(included).size===included.length,`${mode} included IDs must be unique`);
  check(new Set(deferred).size===deferred.length,`${mode} deferred IDs must be unique`);
  check(!included.some(id=>deferred.includes(id)),`${mode} included and deferred IDs overlap`);
  return {included:[...included],deferred:[...deferred]};
}

export function validateDeliveryBinding(binding,mode='delivery proof'){
  check(object(binding),`${mode} binding is required`);
  validateDeliveryPartition(binding.included,binding.deferred,mode);
  check(['complete','partial'].includes(binding.mode),`${mode} mode is invalid`);
  check(binding.mode==='complete'?binding.deferred.length===0:binding.deferred.length>0,`${mode} mode and deferred IDs are inconsistent`);
  return binding;
}
