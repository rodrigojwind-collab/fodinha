import sys
d='site/'
s=open(d+'index.html').read()
peer=open(d+'peerjs.min.js').read().replace('</script','<\\/script')
eng=open(d+'engine.js').read().replace('</script','<\\/script')
s=s.replace('<script src="peerjs.min.js"></script>','<script>'+peer+'</script>')
s=s.replace('<script src="engine.js"></script>','<script>'+eng+'</script>')
assert 'src="engine.js"' not in s and 'src="peerjs' not in s
open('dist/index.html','w').write(s)
print(len(s))
