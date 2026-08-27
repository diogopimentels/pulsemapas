<?php
declare(strict_types=1);

/**
 * Pulse Mapas → ECU Repair SSO.
 * Ticket: base64url(sso1:email:exp:role:display).base64url(hmac_sha256)
 * Secret: ECU_PULSE_SSO_SECRET (php-fpm) or /opt/ecu_repair/sso_secret
 */

ini_set('session.use_strict_mode', '1');
ini_set('session.cookie_httponly', '1');
ini_set('session.cookie_samesite', 'Lax');
if (!headers_sent()) {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    ini_set('session.cookie_secure', $https ? '1' : '0');
}
session_start();

require_once __DIR__ . '/conexao_usuarios.php';
require_once __DIR__ . '/seguranca_login.php';

function sso_fail(string $reason = 'SSO inválido'): void
{
    header('Location: /?sso=fail');
    exit;
}

function sso_b64url_decode(string $data): string
{
    $pad = strlen($data) % 4;
    if ($pad > 0) {
        $data .= str_repeat('=', 4 - $pad);
    }
    $raw = base64_decode(strtr($data, '-_', '+/'), true);
    if ($raw === false) {
        throw new RuntimeException('b64');
    }
    return $raw;
}

function sso_secret(): string
{
    $env = getenv('ECU_PULSE_SSO_SECRET');
    if (is_string($env) && $env !== '') {
        return $env;
    }
    $file = '/opt/ecu_repair/sso_secret';
    if (is_readable($file)) {
        return trim((string) file_get_contents($file));
    }
    throw new RuntimeException('no secret');
}

$ticket = trim((string) ($_GET['t'] ?? ''));
if ($ticket === '' || !str_contains($ticket, '.')) {
    sso_fail();
}

try {
    [$payloadB64, $sigB64] = explode('.', $ticket, 2);
    $payload = sso_b64url_decode($payloadB64);
    $sig = sso_b64url_decode($sigB64);
    $expected = hash_hmac('sha256', $payload, sso_secret(), true);
    if (!hash_equals($expected, $sig)) {
        sso_fail();
    }
    $parts = explode(':', $payload, 5);
    if (count($parts) < 4 || $parts[0] !== 'sso1') {
        sso_fail();
    }
    $email = strtolower(trim($parts[1]));
    $exp = (int) $parts[2];
    $role = count($parts) >= 5 ? strtolower(trim($parts[3])) : 'client';
    $display = count($parts) >= 5 ? trim($parts[4]) : $email;
    if ($exp < time() || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        sso_fail();
    }
} catch (Throwable $e) {
    sso_fail();
}

$ip = getClientIP();
if (ipBanido($pdoUsuarios, $ip)) {
    sso_fail();
}

$stmt = $pdoUsuarios->prepare(
    'SELECT id, nome, email, tipo, bloqueado, aprovado, data_vencimento, tipo_plano
     FROM usuarios WHERE email = ? LIMIT 1'
);
$stmt->execute([$email]);
$usuario = $stmt->fetch(PDO::FETCH_ASSOC);

if (!$usuario && $role === 'master') {
    $stmt = $pdoUsuarios->prepare(
        "SELECT id, nome, email, tipo, bloqueado, aprovado, data_vencimento, tipo_plano
         FROM usuarios WHERE tipo = 'admin' AND bloqueado = 0 AND aprovado = 1
         ORDER BY id ASC LIMIT 1"
    );
    $stmt->execute();
    $usuario = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
}

if (!$usuario) {
    $tipo = in_array($role, ['master', 'admin'], true) ? 'admin' : 'user';
    $plano = $tipo === 'admin' ? 'completo' : 'anual';
    $hash = password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT);
    $ins = $pdoUsuarios->prepare(
        'INSERT INTO usuarios (nome, email, senha, tipo, tipo_plano, aprovado, bloqueado, data_vencimento)
         VALUES (?, ?, ?, ?, ?, 1, 0, ?)'
    );
    $ins->execute([$display !== '' ? $display : $email, $email, $hash, $tipo, $plano, '2099-12-31']);
    $newId = (int) $pdoUsuarios->lastInsertId();
    if ($tipo === 'admin') {
        try {
            $pdoUsuarios->prepare(
                'INSERT OR IGNORE INTO admin (nome, email, senha, aprovado, bloqueado) VALUES (?, ?, ?, 1, 0)'
            )->execute([$display !== '' ? $display : $email, $email, $hash]);
        } catch (Throwable $e) {
            // admin table is optional for some tenants
        }
    }
    $stmt = $pdoUsuarios->prepare(
        'SELECT id, nome, email, tipo, bloqueado, aprovado, data_vencimento, tipo_plano
         FROM usuarios WHERE id = ? LIMIT 1'
    );
    $stmt->execute([$newId]);
    $usuario = $stmt->fetch(PDO::FETCH_ASSOC);
}

if (
    !$usuario
    || (int) ($usuario['bloqueado'] ?? 0) === 1
    || (int) ($usuario['aprovado'] ?? 1) === 0
) {
    sso_fail();
}

if (!empty($usuario['data_vencimento']) && strtotime((string) $usuario['data_vencimento']) < time()) {
    sso_fail();
}

session_regenerate_id(true);
$_SESSION['usuario_id']    = (int) $usuario['id'];
$_SESSION['usuario_nome']  = (string) ($usuario['nome'] ?? '');
$_SESSION['usuario_email'] = (string) ($usuario['email'] ?? '');
$_SESSION['usuario_tipo']  = (string) ($usuario['tipo'] ?? 'user');
$_SESSION['plano']         = (string) ($usuario['tipo_plano'] ?? '');
$_SESSION['vencimento']    = (string) ($usuario['data_vencimento'] ?? '');
$_SESSION['pulse_sso']     = 1;

try {
    registrarSessaoAtiva($pdoUsuarios, (int) $usuario['id']);
    gravarLogLogin($pdoUsuarios, (string) $usuario['email'], 'sucesso', 'Pulse SSO');
} catch (Throwable $e) {
    // session is enough
}

$adminStmt = $pdoUsuarios->prepare(
    'SELECT id, nome FROM admin WHERE email = ? AND aprovado = 1 AND bloqueado = 0 LIMIT 1'
);
$adminStmt->execute([(string) $usuario['email']]);
$adminRow = $adminStmt->fetch(PDO::FETCH_ASSOC);
if ($adminRow) {
    $_SESSION['admin_id']   = (int) $adminRow['id'];
    $_SESSION['admin_nome'] = (string) ($adminRow['nome'] ?: ($usuario['nome'] ?? 'Admin'));
    header('Location: /admin/admin_seguranca.php');
    exit;
}

header('Location: /rep/ecu/index.php');
exit;
