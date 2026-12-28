import { useIdentity } from '../../app/identity.tsx';
import { Card, Details, Page } from '../../ui/index.ts';

const ExternalLink = ({ href }: { href: string }) =>
  href ? (
    <a href={href} target="_blank" rel="noreferrer">
      {href.replace(/^https?:\/\//, '').replace(/\/$/, '')}
    </a>
  ) : null;

export default function AboutPage() {
  const { identity } = useIdentity();
  return (
    <Page title="À propos" description={identity.description} narrow>
      <Card title={identity.name}>
        <Details
          items={[
            ['Version', __APP_VERSION__],
            ['Révision', <code key="revision">{__APP_REVISION__.slice(0, 12)}</code>],
            ['Organisation', identity.organizationName],
            [
              'Assistance',
              identity.supportEmail && <a href={`mailto:${identity.supportEmail}`}>{identity.supportEmail}</a>,
            ],
            ['Site web', identity.websiteUrl && <ExternalLink href={identity.websiteUrl} />],
            ['Code source', identity.githubUrl && <ExternalLink href={identity.githubUrl} />],
          ]}
        />
      </Card>
    </Page>
  );
}
