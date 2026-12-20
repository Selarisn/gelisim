# Gelişim

Günlük sayaç ve bölümlerle kişisel gelişim takibi. Telefonun ana ekranına eklenen, internetsiz de çalışan küçük bir web uygulaması.

- Bağımlılık yok: düz HTML, CSS ve JavaScript
- Veriler yalnızca kullanılan cihazda saklanır, hiçbir yere gönderilmez

## Çalıştırma

```
python -m http.server 5173
```

Sonra `http://localhost:5173` adresini aç.

## Test

```
npm test
```

Bir dosyayı değiştirince `sw.js` içindeki `VERSION` da değişmeli. Testler doğru değeri söyler.
