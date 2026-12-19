'use client';
export type Output = { name: string; data: string };
export default function Files({ files, released = false }: { files: Output[]; released?: boolean }) {
  return (
    <>
      {files.map(({ name, data }) => {
        const image = name.endsWith('.svg') || name.endsWith('.jpg');
        const pdf = name.endsWith('.pdf');
        const src = pdf
          ? 'data:application/pdf;base64,' + data
          : name.endsWith('.jpg')
            ? 'data:image/jpeg;base64,' + data
            : 'data:' +
              (image ? 'image/svg+xml' : 'application/octet-stream') +
              ';charset=utf-8,' +
              encodeURIComponent(data);
        return (
          <section key={name} style={{ marginBlock: 24 }}>
            <h3>{name}</h3>
            {pdf ? (
              <p>PDF · {Math.ceil((data.length * 0.75) / 1024)} KB</p>
            ) : image ? (
              <img alt={name} src={src} style={{ maxWidth: '100%', maxHeight: 600 }} />
            ) : name.endsWith('.html') ? (
              <iframe
                sandbox=""
                title={name}
                srcDoc={data}
                style={{ width: '100%', height: 540, border: 0 }}
              />
            ) : (
              <pre style={{ whiteSpace: 'pre-wrap' }}>{data}</pre>
            )}
            {released && (
              <a href={src} download={name}>
                Download {name}
              </a>
            )}
          </section>
        );
      })}
    </>
  );
}
