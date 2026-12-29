'use client';

/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 로그인한 회원의 프로필을 전체 편집 화면이나 활동별 보완 화면으로 구성한다.
 */

import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import type { ActivityRole } from '@/features/auth/roles';
import type { Me } from '@/features/auth/useMe';

import { AvatarUpload } from './AvatarUpload';
import { MissingProfileFields } from './MissingProfileFields';
import { PortfolioManager } from './PortfolioManager';
import { ProfileForm } from './ProfileForm';
import { ProfileInitial } from './ProfileInitial';

type Props = { activity?: ActivityRole };

/** 인증을 확인한 뒤 회원 ID를 편집 화면의 키로 지정해 계정이 바뀌면 이전 입력 상태를 초기화한다. */
export function MyProfile({ activity }: Props) {
  return (
    <AccessGate role={activity}>
      {(me) => <AccountProfile key={me.id} me={me} activity={activity} />}
    </AccessGate>
  );
}

const labels = { CLIENT: '의뢰인', FREELANCER: '프리랜서' };

/** 프로필이 없으면 첫 활동 선택을 안내한다. 프로필이 있으면 요청한 활동에 맞춰 편집란과 포트폴리오를 배치한다. */
function AccountProfile({ me, activity }: Props & { me: Me }) {
  const { profile } = me;
  if (!profile) {
    return (
      <EmptyState
        title="먼저 프로필을 설정해 주세요"
        action={
          <Button asChild>
            <Link href="/onboarding?next=/me/profile">시작하기</Link>
          </Button>
        }
      />
    );
  }
  // 게시·지원 도중에는 해당 작업에 필요한 항목만 수정한다.
  const section = activity ?? 'BOTH';
  // 게시와 지원을 한 계정으로 할 수 있다. 첫 활동 외에도 필요한 정보가 채워진 활동의 공개 프로필 링크를 함께 보여 준다.
  const visible = {
    CLIENT: profile.role === 'CLIENT' || (profile.companyName?.trim() && profile.industry?.trim()),
    FREELANCER: profile.role === 'FREELANCER' || (profile.category?.trim() && profile.skills.length > 0),
  };
  const roles: ActivityRole[] = section === 'BOTH' ? ['CLIENT', 'FREELANCER'] : [section];
  return (
    <div className="space-y-6">
      <section className="panel p-5 sm:p-8">
        <div className="mb-6 flex flex-wrap items-center gap-4 border-b pb-6">
          <ProfileInitial name={me.name} image={me.image} id={me.id} />
          <div className="min-w-0 break-words">
            <h2 className="text-xl font-semibold">{me.name}</h2>
            <p className="mt-0.5 text-sm text-slate-500">{me.email}</p>
          </div>
          {!activity && (
            <div className="flex flex-wrap gap-2 sm:ml-auto">
              {roles
                .filter((role) => visible[role])
                .map((role) => (
                  <Button key={role} variant="outline" asChild>
                    <Link
                      href={
                        (role === 'FREELANCER' ? '/freelancers/' : '/clients/') +
                        encodeURIComponent(me.id)
                      }
                    >
                      {labels[role]} 프로필 보기
                      <ArrowUpRight aria-hidden />
                    </Link>
                  </Button>
                ))}
            </div>
          )}
        </div>
        <AvatarUpload />
        {roles.map((role) => (
          <MissingProfileFields key={role} me={me} role={role} />
        ))}
        <ProfileForm profile={profile} section={section} />
      </section>
      {section !== 'CLIENT' && <PortfolioManager portfolio={profile.portfolio} />}
    </div>
  );
}
