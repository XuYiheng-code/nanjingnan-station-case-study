const root=process.argv[2];
const {createServer}=await import(root+'/node_modules/vite/dist/node/index.js');
console.log('creating');
const s=await createServer({root,configFile:false,server:{port:5188,strictPort:true,host:'127.0.0.1',watch:null},optimizeDeps:{noDiscovery:true,include:['three']},logLevel:'info'});
console.log('created');await s.listen();s.printUrls();
