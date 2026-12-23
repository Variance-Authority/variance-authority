function mobile(): string {
  return 'mobile';
}

function desktop(): string {
  return 'desktop';
}

export function which(): string {
  return process.env['WHICH'] === 'mobile' ? mobile() : desktop();
}
